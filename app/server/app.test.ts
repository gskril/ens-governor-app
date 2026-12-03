import type { MiddlewareHandler } from 'hono'
import { describe, expect, test, vi } from 'vitest'

import { CACHE, createApp } from './app'
import { CONTENT_PLACEHOLDER, HEAD_PLACEHOLDER } from './head'

const TEMPLATE = `<html><head>${HEAD_PLACEHOLDER}</head><body><div id="root">${CONTENT_PLACEHOLDER}</div></body></html>`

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

const VOTES = {
  forVotes: '1560000000000000000000000',
  againstVotes: '0',
  abstainVotes: '0',
  quorum: '1000000000000000000000000',
}

const PROPOSAL = {
  ...VOTES,
  id: '123',
  title: 'Upgrade the <registrar> & "resolver"',
  description: [
    'https://discuss.ens.domains/t/upgrade/1',
    '',
    '## Abstract',
    '',
    'This proposal upgrades the registrar. It <b>also</b> sets [a resolver](javascript:alert(1)).',
    '',
    '<script>alert(1)</script>',
    '',
    '| Status | Draft |',
    '| ------ | ----- |',
  ].join('\n'),
  proposer: '0x983110309620D911731Ac0932219af06091b6744',
  createdAtTimestamp: '1764500000',
  endTimestamp: '9999999999',
  status: 'active',
  votes: [],
}

const LIST = [
  {
    ...VOTES,
    id: '123',
    title: PROPOSAL.title,
    proposer: PROPOSAL.proposer,
    status: 'active',
    createdAtTimestamp: '1764500000',
    endTimestamp: '9999999999',
  },
  {
    ...VOTES,
    id: '45',
    title: 'Fund the thing',
    proposer: PROPOSAL.proposer,
    status: 'executed',
    createdAtTimestamp: '1700000000',
    endTimestamp: '1700600000',
    executedAtTimestamp: '1701000000',
  },
]

/** An indexer that has the proposal list and proposal 123 */
function found(url: string) {
  const { pathname } = new URL(url)
  if (pathname === '/proposals') return Response.json(LIST)
  if (pathname === '/proposals/123') return Response.json(PROPOSAL)
  return Response.json({ error: 'Not found' }, { status: 404 })
}

const body = (html: string) => html.slice(html.indexOf('<body>'))

describe('home', () => {
  test('has the default head tags and preloads the proposal list', async () => {
    const { app } = setup(found)
    const res = await app.request('/')
    const html = await res.text()

    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe(CACHE.live)
    expect(html).toContain('<title>ENS DAO Proposals</title>')
    expect(html).toContain(
      '<link rel="preload" href="https://indexer.example/proposals" as="fetch" crossorigin="anonymous" />'
    )
    expect(html).not.toContain(HEAD_PLACEHOLDER)
    expect(html).not.toContain(CONTENT_PLACEHOLDER)
  })

  test('lists every proposal as a link for crawlers', async () => {
    const { app, fetch } = setup(found)
    const html = body(await (await app.request('/')).text())

    expect(fetch).toHaveBeenCalledWith(
      'http://indexer.internal/proposals',
      expect.anything()
    )
    expect(html).toContain('Executable Proposals</span></h1>')
    expect(html).toContain('href="/proposal/123"')
    expect(html).toContain(
      'Upgrade the &lt;registrar&gt; &amp; &quot;resolver&quot;'
    )
    expect(html).toContain('href="/proposal/45"')
    expect(html).not.toContain('<registrar>')
  })

  test('is served without the list, briefly cached, when the indexer is down', async () => {
    const { app } = setup(() => Response.json({}, { status: 503 }))
    const res = await app.request('/')
    const html = await res.text()

    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe(CACHE.degraded)
    expect(html).toContain('<title>ENS DAO Proposals</title>')
    expect(html).toContain('<div id="root"></div>')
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
    expect(res.headers.get('Cache-Control')).toBe(CACHE.live)

    const title =
      'ENS DAO | Upgrade the &lt;registrar&gt; &amp; &quot;resolver&quot;'
    expect(html).toContain(`<title>${title}</title>`)
    expect(html).toContain(`<meta property="og:title" content="${title}" />`)
    expect(html).toContain(`<meta name="twitter:title" content="${title}" />`)
    expect(html).not.toContain('<registrar>')

    expect(html).toContain('href="https://indexer.example/proposals/123"')
  })

  test('describe the proposal with the start of its text', async () => {
    const { app } = setup(found)
    const html = await (await app.request('/proposal/123')).text()

    // Skips the forum link, the heading and the table
    const description =
      'This proposal upgrades the registrar. It also sets a resolver.'
    expect(html).toContain(
      `<meta name="description" content="${description}" />`
    )
    expect(html).toContain(
      `<meta property="og:description" content="${description}" />`
    )
    expect(html).toContain(
      `<meta name="twitter:description" content="${description}" />`
    )
  })

  test('render the description as semantic HTML for crawlers', async () => {
    const { app } = setup(found)
    const html = body(await (await app.request('/proposal/123')).text())

    expect(html).toMatch(/<h1[^>]*>Upgrade the &lt;registrar&gt;/)
    expect(html).toMatch(/<h2[^>]*>Abstract<\/h2>/)
    expect(html).toContain('<table')
    expect(html).toContain('href="https://discuss.ens.domains/t/upgrade/1"')
    expect(html).toContain('Nov 30, 2025')
  })

  test('never pass raw HTML or script links through from a description', async () => {
    const { app } = setup(found)
    const html = body(await (await app.request('/proposal/123')).text())

    expect(html).not.toContain('<script>alert(1)</script>')
    expect(html).not.toContain('javascript:')
    expect(html).toContain('a resolver')
  })

  test('have no HTML comments', async () => {
    const { app } = setup(found)
    const pages = ['/', '/proposal/123'].map(async (path) =>
      body(await (await app.request(path)).text())
    )
    for (const html of await Promise.all(pages)) {
      expect(html).not.toContain('<!--')
    }
  })

  test('show the status and votes as the app will, with a disconnected wallet', async () => {
    const { app } = setup(found)
    const html = body(await (await app.request('/proposal/123')).text())

    expect(html).toContain('>ACTIVE</div>')
    expect(html).toContain('Connect Wallet')
    expect(html).toContain('Connect to Vote')
    expect(html).toContain('1.56M')
    expect(html).toContain('Skip to Votes')
    expect(html).toContain('0x9831...6744')
  })

  test('keep the title for link previews when the indexer goes down', async () => {
    let up = true
    const { app } = setup((url) =>
      up ? found(url) : Response.json({}, { status: 503 })
    )

    await app.request('/proposal/123')
    up = false
    const res = await app.request('/proposal/123')
    const html = await res.text()

    expect(res.headers.get('Cache-Control')).toBe(CACHE.degraded)
    expect(html).toContain('<title>ENS DAO | Upgrade the')
    expect(html).toContain(
      '<meta name="description" content="This proposal upgrades the registrar.'
    )
    expect(html).toContain('<div id="root"></div>')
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
          setTimeout(
            () => resolve(found('http://indexer.internal/proposals/123')),
            500
          )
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
      expect(html).toContain('<div id="root"></div>')
    }
  )

  test('do not remember failed lookups', async () => {
    let up = false
    const { app } = setup((url) =>
      up ? found(url) : Response.json({}, { status: 503 })
    )

    await app.request('/proposal/123')
    up = true
    const html = await (await app.request('/proposal/123')).text()
    expect(html).toContain('ENS DAO | Upgrade the')
  })
})

describe('sitemap', () => {
  test('lists the home page and every proposal', async () => {
    const { app } = setup(found)
    const res = await app.request('/sitemap.xml')
    const xml = await res.text()

    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe(
      'application/xml; charset=utf-8'
    )
    expect(res.headers.get('Cache-Control')).toBe(CACHE.page)
    expect(xml).toContain('<loc>https://dao.ens.gregskril.com/</loc>')
    expect(xml).toContain(
      '<loc>https://dao.ens.gregskril.com/proposal/123</loc>'
    )
    expect(xml).toContain(
      '<loc>https://dao.ens.gregskril.com/proposal/45</loc>'
    )
  })

  test('dates each page by the last thing that happened to it', async () => {
    const { app } = setup(found)
    const xml = await (await app.request('/sitemap.xml')).text()

    // Executed, which is later than its creation and end of voting
    expect(xml).toContain(
      '<loc>https://dao.ens.gregskril.com/proposal/45</loc>\n    <lastmod>2023-11-26T12:00:00.000Z</lastmod>'
    )
    // Voting hasn't ended, so it was last changed when it was created
    expect(xml).toContain(
      '<loc>https://dao.ens.gregskril.com/proposal/123</loc>\n    <lastmod>2025-11-30T10:53:20.000Z</lastmod>'
    )
  })

  test('asks crawlers to come back later when the indexer is down', async () => {
    const { app } = setup(() => Response.json({}, { status: 503 }))
    const res = await app.request('/sitemap.xml')

    expect(res.status).toBe(503)
    expect(res.headers.get('Retry-After')).toBe('600')
    expect(res.headers.get('Cache-Control')).toBe(CACHE.none)
  })

  test('is linked from robots.txt', async () => {
    const { app } = setup(found)
    const text = await (await app.request('/robots.txt')).text()
    expect(text).toContain('Sitemap: https://dao.ens.gregskril.com/sitemap.xml')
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
