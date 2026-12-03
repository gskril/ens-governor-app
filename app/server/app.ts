import { Hono, type MiddlewareHandler } from 'hono'
import { compress } from 'hono/compress'

import { type HeadOptions, injectHead } from './head'

type Options = {
  /** The built index.html, with the head placeholder still in it */
  template: string
  /** Where the server looks up proposal titles. Can be a private URL. */
  indexerUrl: string
  /** Where browsers fetch from, for `<link rel="preload">` */
  publicIndexerUrl?: string
  /** Serves the rest of the build (assets, images, etc) */
  serveStatic?: MiddlewareHandler
  fetch?: typeof fetch
  /** Give up on the title after this long rather than hold up the page */
  lookupTimeoutMs?: number
}

/**
 * Pages are the same for everyone, so Railway's CDN serves them from the
 * edge. Browsers always revalidate (`max-age=0`) so a deploy shows up right
 * away; Railway purges cached HTML on deploy.
 */
export const CACHE = {
  page: 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
  /** A proposal that doesn't exist yet might be created soon */
  missing: 'public, max-age=0, s-maxage=60',
  /** The title couldn't be looked up, so try again soon */
  degraded: 'public, max-age=0, s-maxage=10',
  asset: 'public, max-age=31536000, immutable',
  publicFile: 'public, max-age=3600',
} as const

type TitleLookup =
  | { status: 'found'; title: string }
  | { status: 'missing' }
  /** The indexer is down, syncing or slow */
  | { status: 'unknown' }

/** Titles never change, so they're worth remembering across requests */
const MAX_CACHED_TITLES = 500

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
  const titles = new Map<string, string>()

  async function lookupTitle(id: string): Promise<TitleLookup> {
    if (!/^\d{1,78}$/.test(id)) return { status: 'missing' }

    const cached = titles.get(id)
    if (cached) return { status: 'found', title: cached }

    try {
      const response = await fetchFn(
        new URL(`/proposals/${id}`, indexerUrl).toString(),
        { signal: AbortSignal.timeout(lookupTimeoutMs) }
      )

      if (response.status === 404) return { status: 'missing' }
      if (!response.ok) return { status: 'unknown' }

      const { title } = (await response.json()) as { title?: unknown }
      if (typeof title !== 'string') return { status: 'unknown' }

      if (titles.size >= MAX_CACHED_TITLES) {
        titles.delete(titles.keys().next().value!)
      }
      titles.set(id, title)

      return { status: 'found', title }
    } catch {
      return { status: 'unknown' }
    }
  }

  function preload(path: string) {
    if (!publicIndexerUrl) return []
    return [new URL(path, publicIndexerUrl).toString()]
  }

  function page(options: HeadOptions) {
    return injectHead(template, options)
  }

  app.get('/health', (c) => c.text('ok'))

  app.get('/', (c) => {
    c.header('Cache-Control', CACHE.page)
    return c.html(page({ path: '/', preload: preload('/proposals') }))
  })

  app.get('/proposal/:id', async (c) => {
    const id = c.req.param('id')
    const path = `/proposal/${id}`
    const lookup = await lookupTitle(id)

    if (lookup.status === 'missing') {
      c.header('Cache-Control', CACHE.missing)
      return c.html(page({ path, noindex: true }), 404)
    }

    c.header(
      'Cache-Control',
      lookup.status === 'found' ? CACHE.page : CACHE.degraded
    )

    return c.html(
      page({
        path,
        proposalTitle: lookup.status === 'found' ? lookup.title : undefined,
        preload: preload(`/proposals/${id}`),
      })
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
