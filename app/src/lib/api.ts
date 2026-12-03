import type {
  EnhancedProposalSummary,
  EnhancedProposalWithVotes,
} from 'indexer/types'

export const INDEXER_URL = import.meta.env.VITE_INDEXER_URL

/** Requests that take longer than this are treated as a connection problem */
const REQUEST_TIMEOUT_MS = 15_000

export type IndexerErrorKind =
  /** The request never got a response (offline, DNS, CORS, timeout) */
  | 'network'
  /** The indexer is up but hasn't caught up to the chain head yet */
  | 'syncing'
  | 'not-found'
  /** Anything else the indexer or the CDN responded with */
  | 'server'

export class IndexerError extends Error {
  constructor(
    readonly kind: IndexerErrorKind,
    message: string,
    readonly status?: number
  ) {
    super(message)
    this.name = 'IndexerError'
  }
}

export function isIndexerError(
  error: unknown,
  kind?: IndexerErrorKind
): error is IndexerError {
  return error instanceof IndexerError && (!kind || error.kind === kind)
}

export function proposalsUrl() {
  return new URL('/proposals', INDEXER_URL).toString()
}

export function proposalUrl(id: string) {
  return new URL(`/proposals/${id}`, INDEXER_URL).toString()
}

/** Proposal ids are uint256s, so anything that isn't a plain number can't exist */
export function isValidProposalId(id: string) {
  return /^\d{1,78}$/.test(id)
}

async function request<T>(url: string, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)

  let response: Response

  try {
    // No custom headers or options, so the request matches (and reuses) the
    // `<link rel="preload">` the server puts in the page
    response = await fetch(url, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
  } catch (error) {
    // Let React Query see its own cancellations as such
    if (signal?.aborted) throw error
    throw new IndexerError('network', "Couldn't reach the indexer")
  }

  if (response.status === 503) {
    throw new IndexerError('syncing', 'The indexer is syncing', 503)
  }

  // The indexer responds 400 to ids that aren't numbers
  if (response.status === 404 || response.status === 400) {
    throw new IndexerError('not-found', 'Not found', response.status)
  }

  if (!response.ok) {
    throw new IndexerError(
      'server',
      `The indexer responded with ${response.status}`,
      response.status
    )
  }

  try {
    return (await response.json()) as T
  } catch {
    throw new IndexerError('server', 'The indexer sent an invalid response')
  }
}

export async function fetchProposals(signal?: AbortSignal) {
  const json = await request<unknown>(proposalsUrl(), signal)

  if (!Array.isArray(json)) {
    throw new IndexerError('server', 'The indexer sent an invalid response')
  }

  return json as EnhancedProposalSummary[]
}

export async function fetchProposal(id: string, signal?: AbortSignal) {
  if (!isValidProposalId(id)) {
    throw new IndexerError('not-found', 'Not found')
  }

  return request<EnhancedProposalWithVotes>(proposalUrl(id), signal)
}
