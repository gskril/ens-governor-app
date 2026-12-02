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

/** An item of `GET /proposals` */
export type EnhancedProposal = ReplaceBigInts<ProposalRow> & {
  status: Status
  quorumReached: boolean
}

/** `GET /proposals/:id`, with votes sorted by weight */
export type EnhancedProposalWithVotes = EnhancedProposal & {
  votes: ReplaceBigInts<VoteRow>[]
}
