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
}

function setup(indexer: (path: string) => Response | Promise<Response>) {
  return createApp({
    template: TEMPLATE,
    indexerUrl: 'http://indexer.internal',
    publicIndexerUrl: 'https://indexer.example',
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

async function get(app: ReturnType<typeof setup>, path: string) {
  const res = await app.request(path)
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
