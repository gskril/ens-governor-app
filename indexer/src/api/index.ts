import { Hono } from 'hono'

import { indexer } from '../indexer'
import { schema } from '../schema'
import {
  type EnhancedProposalSummary,
  type EnhancedProposalWithVotes,
  PROPOSAL_DETAIL_COLUMNS,
  type ProposalSummaryRow,
} from '../types'
import { getPropQuorumReached, getPropStatus, toJson } from '../utils'

/** Every proposal column except the detail-only ones. */
const proposalSummaryColumns = Object.keys(schema.proposal.columns).filter(
  (c) => !(PROPOSAL_DETAIL_COLUMNS as readonly string[]).includes(c)
) as (keyof ProposalSummaryRow)[]

export const app = new Hono()

// /health, /ready and /status come from the indexer.
for (const path of ['/health', '/ready', '/status']) {
  app.get(path, async (c) => (await indexer.fetch(c.req.raw))!)
}

// The views exist once the first build has caught up to the chain head.
app.use('*', async (c, next) => {
  if (!indexer.status().liveBuild) {
    return c.json({ error: 'Indexer is still syncing' }, 503)
  }
  await next()
})

app.get('/proposals', async (c) => {
  const props = await indexer.db
    .selectFrom('proposal')
    .select(proposalSummaryColumns)
    .orderBy('createdAtBlock', 'desc')
    .orderBy('id', 'desc')
    .limit(50)
    .execute()

  const body: EnhancedProposalSummary[] = props.map((prop) =>
    toJson({
      status: getPropStatus(prop),
      quorumReached: getPropQuorumReached(prop),
      ...prop,
    })
  )

  return c.json(body)
})

app.get('/proposals/:proposalId', async (c) => {
  let proposalId: bigint
  try {
    proposalId = BigInt(c.req.param('proposalId'))
  } catch {
    return c.json({ error: 'Invalid proposal id' }, 400)
  }

  const prop = await indexer.db
    .selectFrom('proposal')
    .selectAll()
    .where('id', '=', proposalId)
    .executeTakeFirst()

  if (!prop) {
    return c.json({ error: 'Proposal not found' }, 404)
  }

  const votes = await indexer.db
    .selectFrom('vote')
    .selectAll()
    .where('proposalId', '=', proposalId)
    .orderBy('weight', 'desc')
    .orderBy('id')
    .execute()

  const body: EnhancedProposalWithVotes = toJson({
    status: getPropStatus(prop),
    quorumReached: getPropQuorumReached(prop),
    ...prop,
    votes,
  })

  return c.json(body)
})
