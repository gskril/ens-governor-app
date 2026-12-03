import { Hono, type MiddlewareHandler } from 'hono'
import { compress } from 'hono/compress'
import type { EnhancedProposal, EnhancedProposalSummary } from 'indexer/types'

import { renderHomeContent, renderProposalContent, summarize } from './content'
import { BASE_URL, type PageOptions, renderPage } from './head'

type Options = {
  /** The built index.html */
  template: string
  /** Where the server fetches proposals. Can be a private URL. */
  indexerUrl: string
  /** Where browsers fetch from, for `<link rel="preload">` */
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
  page: 'public, max-age=0, s-maxage=60, stale-while-revalidate=86400',
  /** The indexer was unavailable, or the proposal doesn't exist yet */
  retry: 'public, max-age=0, s-maxage=10',
  asset: 'public, max-age=31536000, immutable',
  publicFile: 'public, max-age=3600',
} as const

export function createApp({
  template,
  indexerUrl,
  publicIndexerUrl,
  serveStatic,
  fetch: fetchFn = fetch,
  timeoutMs = 3000,
}: Options) {
  const app = new Hono()
  app.use(compress())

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
    const preload =
      dataPath && publicIndexerUrl
        ? [new URL(dataPath, publicIndexerUrl).toString()]
        : []
    return renderPage(template, { preload, ...options })
  }

  app.get('/health', (c) => c.text('ok'))

  app.get('/', async (c) => {
    const proposals =
      await fetchIndexer<EnhancedProposalSummary[]>('/proposals')

    c.header('Cache-Control', proposals ? CACHE.page : CACHE.retry)
    return c.html(
      page(
        { content: proposals ? renderHomeContent(proposals) : '' },
        '/proposals'
      )
    )
  })

  app.get('/proposal/:id', async (c) => {
    const path = `/proposals/${c.req.param('id')}`
    const proposal = /^\d{1,78}$/.test(c.req.param('id'))
      ? await fetchIndexer<EnhancedProposal>(path)
      : null

    if (proposal === null) {
      c.header('Cache-Control', CACHE.retry)
      return c.html(page({ noindex: true }), 404)
    }

    c.header('Cache-Control', proposal ? CACHE.page : CACHE.retry)
    return c.html(
      page(
        {
          proposalTitle: proposal?.title,
          description: proposal && summarize(proposal.description),
          content: proposal ? renderProposalContent(proposal) : '',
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
