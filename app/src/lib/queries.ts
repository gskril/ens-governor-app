import {
  QueryClient,
  type QueryClient as QueryClientType,
  queryOptions,
} from '@tanstack/react-query'
import type { EnhancedProposalSummary } from 'indexer/types'

import { fetchProposal, fetchProposals, isIndexerError } from './api'

/** How long indexer data is fresh for. Matches the CDN cache on the indexer. */
const STALE_TIME_MS = 10_000

/** How often to retry while the indexer is catching up to the chain head */
const SYNCING_POLL_MS = 10_000

export const proposalsQuery = () =>
  queryOptions({
    queryKey: ['proposals'],
    queryFn: ({ signal }) => fetchProposals(signal),
    refetchInterval: (query) =>
      isIndexerError(query.state.error, 'syncing') ? SYNCING_POLL_MS : false,
  })

export const proposalQuery = (id: string) =>
  queryOptions({
    queryKey: ['proposal', id],
    queryFn: ({ signal }) => fetchProposal(id, signal),
    refetchInterval: (query) =>
      isIndexerError(query.state.error, 'syncing') ? SYNCING_POLL_MS : false,
  })

/** The row of the proposal list for a proposal, if the list has loaded */
export function getCachedSummary(
  queryClient: QueryClientType,
  id: string
): EnhancedProposalSummary | undefined {
  return queryClient
    .getQueryData(proposalsQuery().queryKey)
    ?.find((proposal) => proposal.id === id)
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: STALE_TIME_MS,
        // Long enough for the persisted cache to be useful on the next visit
        gcTime: 24 * 60 * 60 * 1000,
        retry: (failureCount, error) => {
          // Retrying won't make a proposal exist
          if (isIndexerError(error, 'not-found')) return false
          // Polled by `refetchInterval` instead
          if (isIndexerError(error, 'syncing')) return false
          return failureCount < 3
        },
      },
    },
  })
}

/**
 * Votes land in the indexer a few seconds after they're mined, and the CDN
 * can serve the old response for a little while after that (it refreshes in
 * the background, so the request after a refresh gets the new data). Refetch
 * a few times until both have caught up.
 */
export function refreshProposalSoon(queryClient: QueryClientType, id: string) {
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['proposal', id] })
    void queryClient.invalidateQueries({ queryKey: ['proposals'] })
  }

  for (const delay of [0, 12_000, 30_000]) setTimeout(refresh, delay)
}
