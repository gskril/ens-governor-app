import { beforeEach, describe, expect, mock, spyOn, test } from 'bun:test'

/** Stands in for the Kysely query builder: every call chains, `execute*` resolves */
function query(rows: unknown[]) {
  const builder: Record<string, unknown> = {}
  for (const method of ['select', 'selectAll', 'where', 'orderBy', 'limit']) {
    builder[method] = () => builder
  }
  builder.execute = async () => rows
  builder.executeTakeFirst = async () => rows[0]
  return builder
}

const state = {
  liveBuild: true as boolean,
  proposals: [] as unknown[],
  votes: [] as unknown[],
  fail: false,
}

mock.module('../indexer', () => ({
  indexer: {
    status: () => ({ liveBuild: state.liveBuild }),
    fetch: async () => Response.json({ ok: true }),
    db: {
      selectFrom: (table: string) => {
        if (state.fail) throw new Error('database is down')
        return query(table === 'vote' ? state.votes : state.proposals)
      },
    },
  },
}))

const { app, CACHE } = await import('./index')

const proposal = {
  id: 1n,
  title: 'Test',
  description: '# Test',
  descriptionHash: '0x',
  proposer: '0x0000000000000000000000000000000000000001',
  targets: [],
  values: [],
  signatures: [],
  calldatas: [],
  startBlock: 1n,
  createdAtBlock: 1n,
  createdAtTimestamp: 1n,
  startTimestamp: 1n,
  endTimestamp: 2n,
  queuedAtTimestamp: null,
  executedAtTimestamp: 3n,
  canceledAtTimestamp: null,
  quorum: 1n,
  forVotes: 2n,
  againstVotes: 0n,
  abstainVotes: 0n,
}

beforeEach(() => {
  state.liveBuild = true
  state.proposals = [proposal]
  state.votes = []
  state.fail = false
})

describe('cache headers', () => {
  test('proposal lists are cached at the edge briefly', async () => {
    const res = await app.request('/proposals')
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe(CACHE.data)
    const body = (await res.json()) as { id: string; status: string }[]
    expect(body[0]).toMatchObject({ id: '1', status: 'executed' })
  })

  test('a proposal is cached at the edge briefly', async () => {
    const res = await app.request('/proposals/1')
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe(CACHE.data)
  })

  test('missing and invalid proposals are cached for a short time', async () => {
    state.proposals = []
    const missing = await app.request('/proposals/2')
    expect(missing.status).toBe(404)
    expect(missing.headers.get('Cache-Control')).toBe(CACHE.missing)

    const invalid = await app.request('/proposals/abc')
    expect(invalid.status).toBe(400)
    expect(invalid.headers.get('Cache-Control')).toBe(CACHE.missing)
  })

  test('syncing responses are never cached', async () => {
    state.liveBuild = false
    const res = await app.request('/proposals')
    expect(res.status).toBe(503)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  test('errors are never cached', async () => {
    state.fail = true
    const log = spyOn(console, 'error').mockImplementation(() => {})
    const res = await app.request('/proposals')
    log.mockRestore()
    expect(res.status).toBe(500)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  test('health checks are never cached', async () => {
    for (const path of ['/health', '/ready', '/status']) {
      const res = await app.request(path)
      expect(res.headers.get('Cache-Control')).toBe('no-store')
    }
  })
})

describe('cors', () => {
  test('any origin can read the API', async () => {
    const res = await app.request('/proposals', {
      headers: { Origin: 'https://dao.ens.gregskril.com' },
    })
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*')
    // A wildcard keeps one cached response valid for every origin
    expect(res.headers.get('Vary')).toBeNull()
  })

  test('preflight requests succeed', async () => {
    const res = await app.request('/proposals', {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'GET',
      },
    })
    expect(res.status).toBe(204)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*')
  })
})
