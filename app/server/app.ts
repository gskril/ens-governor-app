import { type Context, Hono, type MiddlewareHandler } from 'hono'
import { accepts } from 'hono/accepts'
import type {
  EnhancedProposalSummary,
  EnhancedProposalWithVotes,
  Status,
} from 'indexer/types'

import { renderHomeContent, renderProposalContent, summarize } from './content'
import { BASE_URL, type PageOptions, renderPage } from './head'
import { homeMarkdown, proposalMarkdown } from './markdown'

type Options = {
  /** The built index.html */
  template: string
  indexerUrl: string
  /** For `<link rel="preload">`, if different from `indexerUrl` */
  publicIndexerUrl?: string
  serveStatic?: MiddlewareHandler
  fetch?: typeof fetch
  timeoutMs?: number
}

/**
 * Railway's CDN caches pages at the edge. Browsers always revalidate
 * (`max-age=0`), and Railway purges cached HTML on deploy.
 */
export const CACHE = {
  page: 'public, max-age=0, s-maxage=60, stale-while-revalidate=60',
  /** A proposal that's over, whose votes and status can't change */
  final: 'public, max-age=0, s-maxage=86400, stale-while-revalidate=86400',
  /** The indexer was unavailable, or the proposal doesn't exist yet */
  retry: 'public, max-age=0, s-maxage=10',
  asset: 'public, max-age=31536000, immutable',
  publicFile: 'public, max-age=3600',
  /**
   * Markdown chosen by the `Accept` header. Railway's CDN keys its cache on
   * the URL only, so this can't be stored there, where browsers could get it.
   */
  negotiated: 'private, max-age=0',
} as const

const FINAL: Status[] = ['executed', 'canceled', 'defeated', 'expired']

function proposalCache(proposal: { status: Status } | null | undefined) {
  if (!proposal) return CACHE.retry
  return FINAL.includes(proposal.status) ? CACHE.final : CACHE.page
}

export function createApp({
  template,
  indexerUrl,
  publicIndexerUrl = indexerUrl,
  serveStatic,
  fetch: fetchFn = fetch,
  timeoutMs = 3000,
}: Options) {
  const app = new Hono()

  /** The indexer's response, `null` for a 404, or `undefined` if it failed */
  async function fetchIndexer<T>(path: string): Promise<T | null | undefined> {
    try {
      const res = await fetchFn(new URL(path, indexerUrl).toString(), {
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (res.status === 404) return null
      if (res.ok) return (await res.json()) as T
    } catch {}
  }

  /** `dataPath` is what the page will fetch from the indexer, to preload */
  function page(options: PageOptions, dataPath?: string) {
    const preload = dataPath
      ? [new URL(dataPath, publicIndexerUrl).toString()]
      : []
    return renderPage(template, { preload, ...options })
  }

  function wantsMarkdown(c: Context) {
    c.header('Vary', 'Accept')
    const type = accepts(c, {
      header: 'Accept',
      supports: ['text/html', 'text/markdown'],
      default: 'text/html',
    })
    return type === 'text/markdown'
  }

  /** `body` is `null` for a 404, or `undefined` if the indexer failed */
  function markdown(
    c: Context,
    body: string | null | undefined,
    cache: string
  ) {
    c.header('Cache-Control', cache)
    c.header('Content-Type', 'text/markdown; charset=utf-8')
    if (body) return c.body(body)
    if (body === null) return c.body('Not found\n', 404)
    return c.body('The indexer is unavailable. Try again shortly.\n', 503)
  }

  app.get('/health', (c) => c.text('ok'))

  app.get('/llms.txt', async (c) => {
    const proposals =
      await fetchIndexer<EnhancedProposalSummary[]>('/proposals')
    return markdown(
      c,
      proposals && homeMarkdown(proposals),
      proposals ? CACHE.page : CACHE.retry
    )
  })

  app.get('/', async (c) => {
    const negotiated = wantsMarkdown(c)
    const proposals =
      await fetchIndexer<EnhancedProposalSummary[]>('/proposals')
    if (negotiated)
      return markdown(c, proposals && homeMarkdown(proposals), CACHE.negotiated)

    c.header('Cache-Control', proposals ? CACHE.page : CACHE.retry)
    return c.html(
      page(
        {
          content: proposals ? renderHomeContent(proposals) : '',
          markdownUrl: '/llms.txt',
        },
        '/proposals'
      )
    )
  })

  app.get('/proposal/:id', async (c) => {
    const id = c.req.param('id').replace(/\.md$/, '')
    const mdUrl = id !== c.req.param('id')
    const negotiated = !mdUrl && wantsMarkdown(c)
    const path = `/proposals/${id}`
    const proposal = /^\d{1,78}$/.test(id)
      ? await fetchIndexer<EnhancedProposalWithVotes>(path)
      : null
    if (mdUrl || negotiated) {
      const json = new URL(path, publicIndexerUrl).toString()
      return markdown(
        c,
        proposal && proposalMarkdown(proposal, json),
        negotiated ? CACHE.negotiated : proposalCache(proposal)
      )
    }

    if (proposal === null) {
      c.header('Cache-Control', CACHE.retry)
      return c.html(page({ noindex: true }), 404)
    }

    c.header('Cache-Control', proposalCache(proposal))
    return c.html(
      page(
        {
          proposalTitle: proposal?.title,
          description: proposal && summarize(proposal.description),
          content: proposal ? renderProposalContent(proposal) : '',
          markdownUrl: `/proposal/${id}.md`,
        },
        path
      )
    )
  })

  app.get('/sitemap.xml', async (c) => {
    const proposals =
      await fetchIndexer<EnhancedProposalSummary[]>('/proposals')
    if (!proposals) return c.text('Unavailable', 503)

    const urls = ['/', ...proposals.map((p) => `/proposal/${p.id}`)]
    c.header('Cache-Control', CACHE.page)
    c.header('Content-Type', 'application/xml')
    return c.body(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
        .map((url) => `  <url><loc>${BASE_URL}${url}</loc></url>`)
        .join('\n')}\n</urlset>\n`
    )
  })

  app.get('/robots.txt', (c) =>
    c.text(`User-agent: *\nAllow: /\n\nSitemap: ${BASE_URL}/sitemap.xml\n`)
  )

  // Otherwise the raw template would be served as a static file
  app.get('/index.html', (c) => c.redirect('/', 301))

  if (serveStatic) {
    app.use('*', async (c, next) => {
      const res = await serveStatic(c, next)
      if (!res?.ok) return res

      res.headers.set(
        'Cache-Control',
        c.req.path.startsWith('/assets/') ? CACHE.asset : CACHE.publicFile
      )
      return res
    })
  }

  app.notFound((c) => {
    c.header('Cache-Control', CACHE.page)
    return c.html(page({ noindex: true }), 404)
  })

  return app
}
