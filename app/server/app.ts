import { Hono, type MiddlewareHandler } from 'hono'
import { compress } from 'hono/compress'
import type { EnhancedProposalSummary } from 'indexer/types'

import {
  renderDescription,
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
  /**
   * Pages showing statuses and vote totals. Kept fresh so they match what the
   * app shows when it takes over, and so new proposals show up quickly.
   */
  live: 'public, max-age=0, s-maxage=60, stale-while-revalidate=86400',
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

type Proposal = EnhancedProposalSummary & { description: string }

/** The parts of a proposal page that never change */
type Description = {
  title: string
  /** For search results and link previews */
  summary?: string
  /** Rendered from markdown, which takes tens of ms */
  html: string
}

/** Descriptions can be tens of KB each */
const MAX_CACHED_DESCRIPTIONS = 200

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
  const descriptions = new Map<string, Description>()
  // The data only changes when someone votes or a proposal moves along
  const renderHome = memoize(renderHomeContent, 1)
  const renderProposal = memoize(
    (proposal: Proposal) =>
      renderProposalContent(proposal, describe(proposal).html),
    MAX_CACHED_DESCRIPTIONS
  )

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

  function lookupProposal(id: string): Promise<Lookup<Proposal>> {
    if (!/^\d{1,78}$/.test(id)) return Promise.resolve({ status: 'missing' })
    return fetchFromIndexer(`/proposals/${id}`, parseProposal)
  }

  function describe(proposal: Proposal) {
    const cached = descriptions.get(proposal.id)
    if (cached) return cached

    const description: Description = {
      title: proposal.title,
      summary: summarizeDescription(proposal.description),
      html: renderDescription(proposal.description),
    }

    if (descriptions.size >= MAX_CACHED_DESCRIPTIONS) {
      descriptions.delete(descriptions.keys().next().value!)
    }
    descriptions.set(proposal.id, description)
    return description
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
      list.status === 'found' ? CACHE.live : CACHE.degraded
    )
    return c.html(
      page({
        preload: preload('/proposals'),
        content: list.status === 'found' ? renderHome(list.data) : '',
      })
    )
  })

  app.get('/proposal/:id', async (c) => {
    const id = c.req.param('id')
    const lookup = await lookupProposal(id)

    if (lookup.status === 'missing') {
      c.header('Cache-Control', CACHE.missing)
      return c.html(page({ noindex: true }), 404)
    }

    if (lookup.status === 'unknown') {
      // The title is enough for link previews, if it's been seen before
      const seen = descriptions.get(id)
      c.header('Cache-Control', CACHE.degraded)
      return c.html(
        page({
          proposalTitle: seen?.title,
          description: seen?.summary,
          preload: preload(`/proposals/${id}`),
        })
      )
    }

    const proposal = lookup.data
    const { summary } = describe(proposal)
    c.header('Cache-Control', CACHE.live)
    return c.html(
      page({
        proposalTitle: proposal.title,
        description: summary,
        preload: preload(`/proposals/${id}`),
        content: renderProposal(proposal),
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
    return c.html(page({ noindex: true }), 404)
  })

  return app
}

/**
 * Remembers the HTML for the last few inputs, since rendering a page takes
 * tens of ms and the indexer's data changes much less often than pages are
 * requested.
 */
function memoize<T>(render: (data: T) => string, limit: number) {
  const cache = new Map<string, string>()

  return (data: T) => {
    const key = JSON.stringify(data)
    const cached = cache.get(key)
    if (cached !== undefined) return cached

    const html = render(data)
    if (cache.size >= limit) cache.delete(cache.keys().next().value!)
    cache.set(key, html)
    return html
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

const SUMMARY_FIELDS = [
  'id',
  'title',
  'status',
  'proposer',
  'createdAtTimestamp',
  'endTimestamp',
  'forVotes',
  'againstVotes',
  'abstainVotes',
  'quorum',
] as const

/**
 * Checks the fields the pages render. The rest of the shape comes from our
 * own indexer, so it's trusted.
 */
function isSummary(value: unknown): value is EnhancedProposalSummary {
  return (
    isRecord(value) &&
    SUMMARY_FIELDS.every((field) => typeof value[field] === 'string')
  )
}

function parseProposal(body: unknown): Proposal | undefined {
  if (!isSummary(body)) return
  if (typeof (body as Record<string, unknown>).description !== 'string') return
  return body as Proposal
}

function parseProposalList(
  body: unknown
): EnhancedProposalSummary[] | undefined {
  if (!Array.isArray(body) || !body.every(isSummary)) return
  return body
}

/** The last time anything happened to a proposal, in seconds */
function lastChanged(proposal: EnhancedProposalSummary) {
  const now = Date.now() / 1000
  const times = [
    'createdAtTimestamp',
    'endTimestamp',
    'queuedAtTimestamp',
    'executedAtTimestamp',
    'canceledAtTimestamp',
  ]
    .map((key) => Number(proposal[key as keyof EnhancedProposalSummary]))
    .filter((time) => Number.isFinite(time) && time > 0 && time <= now)

  return times.length ? Math.max(...times) : undefined
}

function renderSitemap(proposals: EnhancedProposalSummary[]) {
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

  const updated = proposals.map((p) => ({ id: p.id, at: lastChanged(p) }))
  const newest = Math.max(0, ...updated.map((p) => p.at ?? 0))

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    url(`${BASE_URL}/`, newest || undefined),
    ...updated.map((p) => url(`${BASE_URL}/proposal/${p.id}`, p.at)),
    '</urlset>',
    '',
  ].join('\n')
}
