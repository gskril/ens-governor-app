import { Hono, type MiddlewareHandler } from 'hono'
import { compress } from 'hono/compress'

import {
  type ProposalDetail,
  type ProposalListItem,
  renderHomeContent,
  renderProposalContent,
  summarizeDescription,
} from './content'
import { BASE_URL, type PageOptions, escapeHtml, renderPage } from './head'

type Options = {
  /** The built index.html, with the head placeholder still in it */
  template: string
  /** Where the server looks proposals up. Can be a private URL. */
  indexerUrl: string
  /** Where browsers fetch from, for `<link rel="preload">` */
  publicIndexerUrl?: string
  /** Serves the rest of the build (assets, images, etc) */
  serveStatic?: MiddlewareHandler
  fetch?: typeof fetch
  /** Give up on the indexer after this long rather than hold up the page */
  lookupTimeoutMs?: number
}

/**
 * Pages are the same for everyone, so Railway's CDN serves them from the
 * edge. Browsers always revalidate (`max-age=0`) so a deploy shows up right
 * away; Railway purges cached HTML on deploy.
 */
export const CACHE = {
  page: 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
  /** Lists the proposals, so new ones should show up quickly */
  home: 'public, max-age=0, s-maxage=60, stale-while-revalidate=86400',
  /** A proposal that doesn't exist yet might be created soon */
  missing: 'public, max-age=0, s-maxage=60',
  /** The indexer couldn't be reached, so try again soon */
  degraded: 'public, max-age=0, s-maxage=10',
  none: 'no-store',
  asset: 'public, max-age=31536000, immutable',
  publicFile: 'public, max-age=3600',
} as const

type Lookup<T> =
  | { status: 'found'; data: T }
  | { status: 'missing' }
  /** The indexer is down, syncing, slow or sent something unexpected */
  | { status: 'unknown' }

/** What a proposal page needs, rendered once since it never changes */
type ProposalPage = {
  title: string
  /** For search results and link previews */
  summary?: string
  /** The description as HTML, tens of KB each, hence the limit below */
  content: string
}

/**
 * Proposal titles and descriptions never change, so they're worth rendering
 * once and remembering across requests. Rendering markdown takes tens of ms.
 */
const MAX_CACHED_PROPOSALS = 200

export function createApp({
  template,
  indexerUrl,
  publicIndexerUrl,
  serveStatic,
  fetch: fetchFn = fetch,
  lookupTimeoutMs = 3000,
}: Options) {
  const app = new Hono()
  // Pages are generated per request. Static files arrive already compressed,
  // and compress() leaves responses with a Content-Encoding alone.
  app.use(compress())
  const proposalPages = new Map<string, ProposalPage>()

  async function fetchFromIndexer<T>(
    path: string,
    parse: (body: unknown) => T | undefined
  ): Promise<Lookup<T>> {
    try {
      const response = await fetchFn(new URL(path, indexerUrl).toString(), {
        signal: AbortSignal.timeout(lookupTimeoutMs),
      })

      if (response.status === 404) return { status: 'missing' }
      if (!response.ok) return { status: 'unknown' }

      const data = parse(await response.json())
      return data ? { status: 'found', data } : { status: 'unknown' }
    } catch {
      return { status: 'unknown' }
    }
  }

  async function lookupProposalPage(id: string): Promise<Lookup<ProposalPage>> {
    if (!/^\d{1,78}$/.test(id)) return { status: 'missing' }

    const cached = proposalPages.get(id)
    if (cached) return { status: 'found', data: cached }

    const lookup = await fetchFromIndexer(`/proposals/${id}`, parseProposal)
    if (lookup.status !== 'found') return lookup

    const proposal = lookup.data
    const rendered: ProposalPage = {
      title: proposal.title,
      summary: summarizeDescription(proposal.description),
      content: renderProposalContent(proposal),
    }

    if (proposalPages.size >= MAX_CACHED_PROPOSALS) {
      proposalPages.delete(proposalPages.keys().next().value!)
    }
    proposalPages.set(id, rendered)
    return { status: 'found', data: rendered }
  }

  function lookupProposals() {
    return fetchFromIndexer('/proposals', parseProposalList)
  }

  function preload(path: string) {
    if (!publicIndexerUrl) return []
    return [new URL(path, publicIndexerUrl).toString()]
  }

  function page(options: PageOptions) {
    return renderPage(template, options)
  }

  app.get('/health', (c) => c.text('ok'))

  app.get('/', async (c) => {
    const list = await lookupProposals()

    c.header(
      'Cache-Control',
      list.status === 'found' ? CACHE.home : CACHE.degraded
    )
    return c.html(
      page({
        path: '/',
        preload: preload('/proposals'),
        content: list.status === 'found' ? renderHomeContent(list.data) : '',
      })
    )
  })

  app.get('/proposal/:id', async (c) => {
    const id = c.req.param('id')
    const path = `/proposal/${id}`
    const lookup = await lookupProposalPage(id)

    if (lookup.status === 'missing') {
      c.header('Cache-Control', CACHE.missing)
      return c.html(page({ path, noindex: true }), 404)
    }

    if (lookup.status === 'unknown') {
      c.header('Cache-Control', CACHE.degraded)
      return c.html(page({ path, preload: preload(`/proposals/${id}`) }))
    }

    const { title, summary, content } = lookup.data
    c.header('Cache-Control', CACHE.page)
    return c.html(
      page({
        path,
        proposalTitle: title,
        description: summary,
        preload: preload(`/proposals/${id}`),
        content,
      })
    )
  })

  app.get('/sitemap.xml', async (c) => {
    const list = await lookupProposals()

    if (list.status !== 'found') {
      // Crawlers try again later rather than dropping every page
      c.header('Cache-Control', CACHE.none)
      c.header('Retry-After', '600')
      return c.text('The proposal list is unavailable', 503)
    }

    c.header('Cache-Control', CACHE.page)
    c.header('Content-Type', 'application/xml; charset=utf-8')
    return c.body(renderSitemap(list.data))
  })

  app.get('/robots.txt', (c) => {
    c.header('Cache-Control', CACHE.publicFile)
    return c.text(
      `User-agent: *\nAllow: /\n\nSitemap: ${BASE_URL}/sitemap.xml\n`
    )
  })

  // The raw template has no head tags
  app.get('/index.html', (c) => c.redirect('/', 301))

  if (serveStatic) {
    app.use('*', async (c, next) => {
      // Responds when the file exists, otherwise moves on to the 404 below
      const res = await serveStatic(c, next)
      if (!res?.ok) return res

      res.headers.set(
        'Cache-Control',
        c.req.path.startsWith('/assets/') ? CACHE.asset : CACHE.publicFile
      )
      return res
    })
  }

  // Anything else is a page that doesn't exist. The app renders its 404.
  app.notFound((c) => {
    c.header('Cache-Control', CACHE.page)
    return c.html(page({ path: c.req.path, noindex: true }), 404)
  })

  return app
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function parseProposal(body: unknown): ProposalDetail | undefined {
  if (!isRecord(body)) return
  const { id, title, description, proposer, createdAtTimestamp } = body
  if (
    typeof id !== 'string' ||
    typeof title !== 'string' ||
    typeof description !== 'string' ||
    typeof proposer !== 'string' ||
    typeof createdAtTimestamp !== 'string'
  ) {
    return
  }
  return { id, title, description, proposer, createdAtTimestamp }
}

type SitemapProposal = ProposalListItem & { updatedAt?: number }

function parseProposalList(body: unknown): SitemapProposal[] | undefined {
  if (!Array.isArray(body)) return
  const items: SitemapProposal[] = []

  for (const item of body) {
    if (!isRecord(item)) return
    if (typeof item.id !== 'string' || typeof item.title !== 'string') return
    items.push({
      id: item.id,
      title: item.title,
      status: typeof item.status === 'string' ? item.status : undefined,
      updatedAt: lastChanged(item),
    })
  }

  return items
}

/** The last time anything happened to a proposal, in seconds */
function lastChanged(item: Record<string, unknown>) {
  const now = Date.now() / 1000
  const times = [
    'createdAtTimestamp',
    'endTimestamp',
    'queuedAtTimestamp',
    'executedAtTimestamp',
    'canceledAtTimestamp',
  ]
    .map((key) => Number(item[key]))
    .filter((time) => Number.isFinite(time) && time > 0 && time <= now)

  return times.length ? Math.max(...times) : undefined
}

function renderSitemap(proposals: SitemapProposal[]) {
  const url = (loc: string, updatedAt?: number) =>
    [
      '  <url>',
      `    <loc>${escapeHtml(loc)}</loc>`,
      updatedAt
        ? `    <lastmod>${new Date(updatedAt * 1000).toISOString()}</lastmod>`
        : null,
      '  </url>',
    ]
      .filter(Boolean)
      .join('\n')

  const newest = Math.max(0, ...proposals.map((p) => p.updatedAt ?? 0))

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    url(`${BASE_URL}/`, newest || undefined),
    ...proposals.map((p) => url(`${BASE_URL}/proposal/${p.id}`, p.updatedAt)),
    '</urlset>',
    '',
  ].join('\n')
}
