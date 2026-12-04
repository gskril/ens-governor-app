import { describe, expect, test } from 'vitest'

import { CACHE, createApp } from './app'
import { CONTENT_PLACEHOLDER, HEAD_PLACEHOLDER } from './head'

const TEMPLATE = `<html><head>${HEAD_PLACEHOLDER}</head><body><div id="root">${CONTENT_PLACEHOLDER}</div></body></html>`

const PROPOSAL = {
  id: '123',
  title: 'Upgrade the <registrar>',
  description: [
    'https://discuss.ens.domains/t/upgrade/1',
    '## Abstract',
    'This upgrades the registrar. It <b>also</b> sets [a resolver](javascript:alert(1)).',
    '<script>alert(1)</script>',
  ].join('\n\n'),
  proposer: '0x983110309620D911731Ac0932219af06091b6744',
  status: 'active',
  createdAtTimestamp: '1764500000',
  endTimestamp: '9999999999',
  forVotes: '1560000000000000000000000',
  againstVotes: '0',
  abstainVotes: '0',
  quorum: '1000000000000000000000000',
  quorumReached: true,
  startTimestamp: '1764500000',
  targets: ['0x57f1887a8BF19b14fC0dF6Fd9B2acc9Af147eA85'],
  values: ['0'],
  signatures: [''],
  calldatas: ['0x1234'],
  votes: [
    {
      voter: '0xb8c2C29ee19D8307cb7255e1Cd9CbDE883A267d5',
      support: 1,
      weight: '1560000000000000000000000',
      reason: 'Looks good |\nship it',
    },
  ],
}

function setup(indexer: (path: string) => Response | Promise<Response>) {
  return createApp({
    template: TEMPLATE,
    indexerUrl: 'https://indexer.example',
    fetch: (async (url: string, init?: RequestInit) => {
      // Like fetch, give up when the timeout fires
      const abort = new Promise<never>((_, reject) =>
        init?.signal?.addEventListener('abort', () => reject(new Error()))
      )
      return Promise.race([indexer(new URL(url).pathname), abort])
    }) as typeof fetch,
    timeoutMs: 50,
  })
}

function indexer(path: string) {
  if (path === '/proposals') return Response.json([PROPOSAL])
  if (path === '/proposals/123') return Response.json(PROPOSAL)
  return new Response(null, { status: 404 })
}

async function get(
  app: ReturnType<typeof setup>,
  path: string,
  headers?: HeadersInit
) {
  const res = await app.request(path, { headers })
  return { res, html: await res.text() }
}

describe('pages include their content for crawlers', () => {
  test('home lists every proposal', async () => {
    const { html } = await get(setup(indexer), '/')

    expect(html).toContain('<title>ENS DAO Proposals</title>')
    expect(html).toContain('href="/proposal/123"')
    expect(html).toContain('Upgrade the &lt;registrar&gt;')
    expect(html).toContain(
      'rel="preload" href="https://indexer.example/proposals"'
    )
  })

  test('proposal pages have their title, summary and description', async () => {
    const { res, html } = await get(setup(indexer), '/proposal/123')

    expect(res.headers.get('Cache-Control')).toBe(CACHE.page)
    expect(html).toContain(
      '<title>ENS DAO | Upgrade the &lt;registrar&gt;</title>'
    )
    expect(html).toContain(
      '<meta name="description" content="This upgrades the registrar. It also sets a resolver." />'
    )
    expect(html).toMatch(/<h2[^>]*>Abstract<\/h2>/)
    expect(html).toContain('Connect to Vote')
  })

  test('raw HTML and script links in descriptions are dropped', async () => {
    const { html } = await get(setup(indexer), '/proposal/123')

    expect(html).not.toContain('<script>')
    expect(html).not.toContain('javascript:')
  })
})

describe('markdown for agents', () => {
  const BROWSER = 'text/html,application/xhtml+xml,*/*;q=0.8'
  const AGENT = 'text/markdown, text/html, */*'

  test('proposals have their details, actions, votes and description', async () => {
    const { res, html: md } = await get(setup(indexer), '/proposal/123.md')

    expect(res.headers.get('Content-Type')).toContain('text/markdown')
    expect(res.headers.get('Cache-Control')).toBe(CACHE.page)
    expect(md).toContain('# Upgrade the <registrar>\n')
    expect(md).toContain('1,560,000 for, 0 against, 0 abstain')
    expect(md).toContain(
      'Call 0x57f1887a8BF19b14fC0dF6Fd9B2acc9Af147eA85 with 0 ETH'
    )
    expect(md).toContain('| For | 1,560,000 | Looks good \\| ship it |')
    expect(md).toContain('## Abstract')
  })

  test('the home page lists proposals with links to their markdown', async () => {
    const { html: md } = await get(setup(indexer), '/llms.txt')

    expect(md).toContain(
      '| [Upgrade the <registrar>](https://dao.ens.gregskril.com/proposal/123.md) | active |'
    )
  })

  test.each(['/', '/proposal/123'])(
    '%s is markdown when asked for, and never cached at the edge',
    async (path) => {
      const app = setup(indexer)
      const agent = await get(app, path, { Accept: AGENT })
      const browser = await get(app, path, { Accept: BROWSER })

      expect(agent.res.headers.get('Content-Type')).toContain('text/markdown')
      expect(agent.res.headers.get('Cache-Control')).toBe(CACHE.negotiated)
      expect(browser.res.headers.get('Content-Type')).toContain('text/html')
      expect(browser.html).toContain('rel="alternate" type="text/markdown"')
      for (const { res } of [agent, browser]) {
        expect(res.headers.get('Vary')).toBe('Accept')
      }
    }
  )

  test('errors are markdown too', async () => {
    const missing = await get(setup(indexer), '/proposal/999.md')
    const down = await get(
      setup(() => new Response(null, { status: 503 })),
      '/proposal/123.md'
    )

    expect(missing.res.status).toBe(404)
    expect(down.res.status).toBe(503)
    expect(down.res.headers.get('Cache-Control')).toBe(CACHE.retry)
  })
})

test('finished proposals are cached for longer', async () => {
  const app = setup(() => Response.json({ ...PROPOSAL, status: 'executed' }))

  for (const path of ['/proposal/123', '/proposal/123.md']) {
    const { res } = await get(app, path)
    expect(res.headers.get('Cache-Control')).toBe(CACHE.final)
  }
})

describe('missing proposals', () => {
  test.each(['/proposal/999', '/proposal/abc'])('%s is a 404', async (path) => {
    const { res, html } = await get(setup(indexer), path)

    expect(res.status).toBe(404)
    expect(html).toContain('<meta name="robots" content="noindex" />')
  })
})

describe('when the indexer is unavailable', () => {
  test.each([
    ['down', () => new Response(null, { status: 503 })],
    ['slow', () => new Promise<Response>(() => {})],
  ])('pages are still served when it is %s', async (_, failing) => {
    for (const path of ['/', '/proposal/123']) {
      const { res, html } = await get(setup(failing), path)

      expect(res.status).toBe(200)
      expect(res.headers.get('Cache-Control')).toBe(CACHE.retry)
      expect(html).toContain('<div id="root"></div>')
    }
  })
})

test('the sitemap lists every proposal', async () => {
  const { html } = await get(setup(indexer), '/sitemap.xml')

  expect(html).toContain('<loc>https://dao.ens.gregskril.com/</loc>')
  expect(html).toContain(
    '<loc>https://dao.ens.gregskril.com/proposal/123</loc>'
  )
})
