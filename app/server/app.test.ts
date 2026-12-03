import type { MiddlewareHandler } from 'hono'
import { describe, expect, test, vi } from 'vitest'

import { CACHE, createApp } from './app'
import { HEAD_PLACEHOLDER } from './head'

const TEMPLATE = `<html><head>${HEAD_PLACEHOLDER}</head><body></body></html>`

function setup(indexer: (url: string) => Response | Promise<Response>) {
  // Behaves like fetch, which gives up when its signal aborts
  const fetch = vi.fn(
    (input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(init.signal!.reason)
        )
        Promise.resolve()
          .then(() => indexer(String(input)))
          .then(resolve, reject)
      })
  )
  const serveStatic: MiddlewareHandler = async (c, next) => {
    if (c.req.path === '/assets/index-abc.js') {
      return c.body('console.log(1)', 200, {
        'Content-Type': 'text/javascript',
      })
    }
    if (c.req.path === '/img/logo.svg') {
      return c.body('<svg/>', 200, { 'Content-Type': 'image/svg+xml' })
    }
    await next()
  }

  const app = createApp({
    template: TEMPLATE,
    indexerUrl: 'http://indexer.internal',
    publicIndexerUrl: 'https://indexer.example',
    serveStatic,
    fetch: fetch as unknown as typeof globalThis.fetch,
    lookupTimeoutMs: 50,
  })

  return { app, fetch }
}

const found = () =>
  Response.json({ title: 'Upgrade the <registrar> & "resolver"' })

describe('home', () => {
  test('has the default head tags and preloads the proposal list', async () => {
    const { app, fetch } = setup(found)
    const res = await app.request('/')
    const html = await res.text()

    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe(CACHE.page)
    expect(html).toContain('<title>ENS DAO Proposals</title>')
    expect(html).toContain(
      '<link rel="preload" href="https://indexer.example/proposals" as="fetch" crossorigin="anonymous" />'
    )
    expect(html).toContain('&quot;title&quot;:&quot;View Proposals&quot;')
    expect(html).not.toContain(HEAD_PLACEHOLDER)
    // The home page doesn't need to look anything up
    expect(fetch).not.toHaveBeenCalled()
  })

  test('/index.html redirects home instead of serving the raw template', async () => {
    const { app } = setup(found)
    const res = await app.request('/index.html')
    expect(res.status).toBe(301)
    expect(res.headers.get('Location')).toBe('/')
  })
})

describe('proposal pages', () => {
  test('get the proposal title, escaped, in every title tag', async () => {
    const { app, fetch } = setup(found)
    const res = await app.request('/proposal/123')
    const html = await res.text()

    expect(fetch).toHaveBeenCalledWith(
      'http://indexer.internal/proposals/123',
      expect.anything()
    )
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe(CACHE.page)

    const title =
      'ENS DAO | Upgrade the &lt;registrar&gt; &amp; &quot;resolver&quot;'
    expect(html).toContain(`<title>${title}</title>`)
    expect(html).toContain(`<meta property="og:title" content="${title}" />`)
    expect(html).toContain(`<meta name="twitter:title" content="${title}" />`)
    expect(html).not.toContain('<registrar>')

    expect(html).toContain('&quot;title&quot;:&quot;View Proposal&quot;')
    expect(html).toContain(
      '&quot;url&quot;:&quot;https://dao.ens.gregskril.com/proposal/123&quot;'
    )
    expect(html).toContain('href="https://indexer.example/proposals/123"')
  })

  test('remember titles, which never change', async () => {
    const { app, fetch } = setup(found)
    await app.request('/proposal/123')
    await app.request('/proposal/123')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  test('404 with noindex when the proposal does not exist', async () => {
    const { app } = setup(() => Response.json({}, { status: 404 }))
    const res = await app.request('/proposal/999')
    const html = await res.text()

    expect(res.status).toBe(404)
    expect(res.headers.get('Cache-Control')).toBe(CACHE.missing)
    expect(html).toContain('<meta name="robots" content="noindex" />')
    expect(html).toContain('<title>ENS DAO Proposals</title>')
  })

  test('404 without asking the indexer when the id is not a number', async () => {
    const { app, fetch } = setup(found)
    const res = await app.request('/proposal/not-a-number')
    expect(res.status).toBe(404)
    expect(fetch).not.toHaveBeenCalled()
  })

  test.each([
    ['is syncing', () => Response.json({}, { status: 503 })],
    ['is unreachable', () => Promise.reject(new TypeError('fetch failed'))],
    ['sends garbage', () => new Response('<html>oops</html>')],
    [
      'is too slow',
      () =>
        new Promise<Response>((resolve) =>
          setTimeout(() => resolve(found()), 500)
        ),
    ],
  ])(
    'still serve the page, briefly cached, when the indexer %s',
    async (_, indexer) => {
      const { app } = setup(indexer)
      const res = await app.request('/proposal/123')
      const html = await res.text()

      expect(res.status).toBe(200)
      expect(res.headers.get('Cache-Control')).toBe(CACHE.degraded)
      expect(html).toContain('<title>ENS DAO Proposals</title>')
      expect(html).not.toContain('noindex')
    }
  )

  test('do not remember failed lookups', async () => {
    let up = false
    const { app } = setup(() =>
      up ? found() : Response.json({}, { status: 503 })
    )

    await app.request('/proposal/123')
    up = true
    const html = await (await app.request('/proposal/123')).text()
    expect(html).toContain('ENS DAO | Upgrade the')
  })
})

describe('everything else', () => {
  test('hashed assets are cached forever', async () => {
    const { app } = setup(found)
    const res = await app.request('/assets/index-abc.js')
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe(CACHE.asset)
  })

  test('other public files are cached for an hour', async () => {
    const { app } = setup(found)
    const res = await app.request('/img/logo.svg')
    expect(res.headers.get('Cache-Control')).toBe(CACHE.publicFile)
  })

  test('unknown pages get the app with a 404 status', async () => {
    const { app } = setup(found)
    const res = await app.request('/nope')
    const html = await res.text()
    expect(res.status).toBe(404)
    expect(html).toContain('noindex')
    expect(html).toContain('<title>ENS DAO Proposals</title>')
  })

  test('the health check responds without the indexer', async () => {
    const { app, fetch } = setup(found)
    const res = await app.request('/health')
    expect(res.status).toBe(200)
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('compression', () => {
  test('gzips pages for clients that accept it', async () => {
    const { app } = setup(found)
    const res = await app.request('/', {
      headers: { 'Accept-Encoding': 'gzip' },
    })

    expect(res.headers.get('Content-Encoding')).toBe('gzip')
    const html = await new Response(
      res.body!.pipeThrough(new DecompressionStream('gzip'))
    ).text()
    expect(html).toContain('<title>ENS DAO Proposals</title>')
  })

  test('sends pages uncompressed otherwise', async () => {
    const { app } = setup(found)
    const res = await app.request('/')
    expect(res.headers.get('Content-Encoding')).toBeNull()
  })
})
