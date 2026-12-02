import { type Tokens, marked } from 'marked'

import type { ProposalSummaryRow, ReplaceBigInts, Status } from './types'

function getFirstHeadingToken(description: string) {
  const tokens = marked.lexer(description)
  return tokens.find(
    (token) => token.type === 'heading' && token.depth === 1
  ) as Tokens.Heading | undefined
}

export function getTitle(description: string) {
  const firstHeading = getFirstHeadingToken(description)
  return firstHeading?.text ?? description.slice(0, 60) + '...'
}

export function removeTitle(description: string) {
  const firstHeading = getFirstHeadingToken(description)
  return description.slice(firstHeading?.raw.length)
}

// https://github.com/OpenZeppelin/openzeppelin-contracts/blob/master/contracts/governance/Governor.sol#L138
export function getPropStatus(prop: ProposalSummaryRow): Status {
  const now = BigInt(Math.floor(Date.now() / 1000))

  if (prop.executedAtTimestamp) return 'executed'
  if (prop.canceledAtTimestamp) return 'canceled'
  if (prop.queuedAtTimestamp) return 'queued'
  if (prop.startTimestamp > now) return 'pending'
  if (prop.endTimestamp >= now) return 'active'

  const quorumReached = getPropQuorumReached(prop)
  const positiveVote = prop.forVotes > prop.againstVotes

  if (positiveVote && quorumReached) return 'succeeded'
  return 'defeated'
}

// ENS counts for and abstain votes towards quorum
export function getPropQuorumReached(prop: ProposalSummaryRow) {
  return prop.forVotes + prop.abstainVotes >= prop.quorum
}

/** Converts bigints to strings for JSON responses. */
export function toJson<T>(value: T): ReplaceBigInts<T> {
  return JSON.parse(
    JSON.stringify(value, (_, v) => (typeof v === 'bigint' ? String(v) : v))
  )
}
