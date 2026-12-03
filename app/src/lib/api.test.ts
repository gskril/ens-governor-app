import { describe, expect, test } from 'vitest'

import { mockIndexer, offline } from '@/test/utils'

import { IndexerError, fetchProposal, fetchProposals } from './api'

async function errorOf(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    return error as IndexerError
  }
  throw new Error('Expected the request to fail')
}

describe('fetchProposals', () => {
  test('returns the list', async () => {
    mockIndexer({ '/proposals': () => Response.json([{ id: '1' }]) })
    await expect(fetchProposals()).resolves.toEqual([{ id: '1' }])
  })

  test.each([
    ['network', offline],
    ['syncing', () => Response.json({ error: 'syncing' }, { status: 503 })],
    ['server', () => new Response('Bad gateway', { status: 502 })],
    ['server', () => new Response('<html>not json</html>')],
    // The indexer used to send an error object instead of a list
    ['server', () => Response.json({ error: 'oops' })],
  ] as const)('a %s error', async (kind, route) => {
    mockIndexer({ '/proposals': route })
    const error = await errorOf(fetchProposals())
    expect(error).toBeInstanceOf(IndexerError)
    expect(error.kind).toBe(kind)
  })

  test('lets cancellations through as they are', async () => {
    mockIndexer({ '/proposals': offline })
    const controller = new AbortController()
    controller.abort()
    const error = await errorOf(fetchProposals(controller.signal))
    expect(error).not.toBeInstanceOf(IndexerError)
  })
})

describe('fetchProposal', () => {
  test('a missing proposal is not found', async () => {
    mockIndexer({})
    expect((await errorOf(fetchProposal('5'))).kind).toBe('not-found')
  })

  test('an invalid id is not found without a request', async () => {
    const fetch = mockIndexer({})
    expect((await errorOf(fetchProposal('abc'))).kind).toBe('not-found')
    expect(fetch).not.toHaveBeenCalled()
  })

  test('requests exactly the preloaded URL', async () => {
    const fetch = mockIndexer({
      '/proposals/7': () => Response.json({ id: '7' }),
    })
    await fetchProposal('7')
    expect(String(fetch.mock.calls[0]![0])).toBe(
      'https://indexer.test/proposals/7'
    )
  })
})
