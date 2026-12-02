import type { Row } from '@gregskril/evm-indexer/schema'

import type { schema } from './schema'

export type Status =
  | 'pending'
  | 'active'
  | 'canceled'
  | 'defeated'
  | 'succeeded'
  | 'queued'
  | 'executed'
  | 'expired'

/** JSON responses carry bigints as strings. */
export type ReplaceBigInts<T> = T extends bigint
  ? string
  : T extends readonly (infer U)[]
    ? ReplaceBigInts<U>[]
    : T extends object
      ? { [K in keyof T]: ReplaceBigInts<T[K]> }
      : T

export type ProposalRow = Row<typeof schema.proposal>
export type VoteRow = Row<typeof schema.vote>

/**
 * Proposal columns only the proposal page needs. `GET /proposals` leaves them out: the calldata
 * and descriptions are ~95% of its size.
 */
export const PROPOSAL_DETAIL_COLUMNS = [
  'description',
  'calldatas',
  'targets',
  'values',
  'signatures',
] as const
export type ProposalSummaryRow = Omit<
  ProposalRow,
  (typeof PROPOSAL_DETAIL_COLUMNS)[number]
>

/** An item of `GET /proposals` */
export type EnhancedProposalSummary = ReplaceBigInts<ProposalSummaryRow> & {
  status: Status
  quorumReached: boolean
}

/** A full proposal, as `GET /proposals/:id` returns it */
export type EnhancedProposal = ReplaceBigInts<ProposalRow> & {
  status: Status
  quorumReached: boolean
}

/** `GET /proposals/:id`, with votes sorted by weight */
export type EnhancedProposalWithVotes = EnhancedProposal & {
  votes: ReplaceBigInts<VoteRow>[]
}
