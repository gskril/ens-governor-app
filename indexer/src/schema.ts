import { t, table } from '@gregskril/evm-indexer/schema'
import type { Hex } from 'viem'

export const schema = {
  proposal: table(
    {
      id: t.bigint().primaryKey(),
      title: t.text().notNull(),
      description: t.text().notNull(),
      descriptionHash: t.hex().notNull(),
      proposer: t.hex().notNull(),
      targets: t.json<readonly Hex[]>().notNull(),
      // uint256 values as decimal strings
      values: t.json<readonly string[]>().notNull(),
      signatures: t.json<readonly string[]>().notNull(),
      calldatas: t.json<readonly Hex[]>().notNull(),
      // Snapshot block for voting power
      startBlock: t.bigint().notNull(),
      createdAtBlock: t.bigint().notNull(),
      createdAtTimestamp: t.bigint().notNull(),
      // Estimated from the voting delay and period in blocks, at 12s per block
      startTimestamp: t.bigint().notNull(),
      endTimestamp: t.bigint().notNull(),
      queuedAtTimestamp: t.bigint(),
      executedAtTimestamp: t.bigint(),
      canceledAtTimestamp: t.bigint(),
      quorum: t.bigint().notNull(),
      forVotes: t.bigint().notNull(),
      againstVotes: t.bigint().notNull(),
      abstainVotes: t.bigint().notNull(),
    },
    { indexes: [['createdAtBlock']] }
  ),
  vote: table(
    {
      id: t.text().primaryKey(),
      proposalId: t.bigint().notNull(),
      voter: t.hex().notNull(),
      // 0 = against, 1 = for, 2 = abstain
      support: t.int().notNull(),
      weight: t.bigint().notNull(),
      reason: t.text().notNull(),
    },
    { indexes: [['proposalId', 'weight']] }
  ),
}
