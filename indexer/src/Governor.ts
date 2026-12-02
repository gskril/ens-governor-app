import { type Hex, keccak256, toHex } from 'viem'

import { GovernorContract } from '../contracts'
import { indexer } from './indexer'
import { getTitle, removeTitle } from './utils'

// Mainnet block time, used to turn the voting delay and period (in blocks) into timestamps
const BLOCK_TIME = 12n

indexer.on('Governor:ProposalCreated', async ({ event, db, client }) => {
  const { args, block } = event

  // Minimum number of for + abstain votes required for the proposal to pass
  const quorum = await client.readContract({
    abi: GovernorContract.abi,
    address: GovernorContract.address,
    functionName: 'quorum',
    args: [block.number - 1n],
  })

  // startBlock = creation block + votingDelay, endBlock = startBlock + votingPeriod
  const startTimestamp =
    block.timestamp + (args.startBlock - block.number) * BLOCK_TIME
  const endTimestamp =
    startTimestamp + (args.endBlock - args.startBlock) * BLOCK_TIME

  await db.insert('proposal', {
    id: args.proposalId,
    title: getTitle(args.description),
    description: removeTitle(args.description),
    descriptionHash: keccak256(toHex(args.description)),
    proposer: args.proposer,
    targets: args.targets.map((target) => target.toLowerCase() as Hex),
    values: args.values.map(String),
    signatures: args.signatures,
    calldatas: args.calldatas,
    startBlock: args.startBlock,
    createdAtBlock: block.number,
    createdAtTimestamp: block.timestamp,
    startTimestamp,
    endTimestamp,
    quorum,
    forVotes: 0n,
    againstVotes: 0n,
    abstainVotes: 0n,
  })
})

indexer.on('Governor:ProposalCanceled', async ({ event, db }) => {
  await db.update(
    'proposal',
    { id: event.args.proposalId },
    { canceledAtTimestamp: event.block.timestamp }
  )
})

indexer.on('Governor:ProposalQueued', async ({ event, db }) => {
  await db.update(
    'proposal',
    { id: event.args.proposalId },
    { queuedAtTimestamp: event.block.timestamp }
  )
})

indexer.on('Governor:ProposalExecuted', async ({ event, db }) => {
  await db.update(
    'proposal',
    { id: event.args.proposalId },
    { executedAtTimestamp: event.block.timestamp }
  )
})

const tallyColumn = {
  0: 'againstVotes',
  1: 'forVotes',
  2: 'abstainVotes',
} as const

indexer.on('Governor:VoteCast', async ({ event, db }) => {
  const { voter, proposalId, support, weight, reason } = event.args

  await db.insert('vote', {
    id: event.id,
    proposalId,
    voter,
    support,
    weight,
    reason,
  })

  const column = tallyColumn[support as keyof typeof tallyColumn]
  if (column) {
    await db.update('proposal', { id: proposalId }, (row) => ({
      [column]: row[column] + weight,
    }))
  }
})
