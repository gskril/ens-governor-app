import { replaceBigInts } from 'evm-indexer'
import { Hono } from 'hono'

import { indexer } from '../../indexer.config'
import { getPropQuorumReached } from '../utils'
import { getPropStatus } from '../utils'

const app = new Hono()

app.get('/health', (c) => c.text('', 200))

app.get('/ready', (c) =>
  indexer.isReady()
    ? c.text('', 200)
    : c.text('Historical indexing is not complete.', 503)
)

app.get('/status', (c) => c.json(indexer.status()))

app.get('/proposals', async (c) => {
  const props = await indexer.db.query.proposal.findMany({
    limit: 50,
    orderBy: (table, { desc }) => [desc(table.createdAtBlock)],
  })

  if (!props) {
    return c.json({ error: 'Proposals not found' }, 404)
  }

  const propsWithStatus = props.map((prop) => {
    const status = getPropStatus(prop)
    const quorumReached = getPropQuorumReached(prop)
    return { status, quorumReached, ...prop }
  })

  return c.json(replaceBigInts(propsWithStatus, (v) => String(v)))
})

app.get('/proposals/:proposalId', async (c) => {
  const proposalId = c.req.param('proposalId')
  const prop = await indexer.db.query.proposal.findFirst({
    where: (cols, { eq }) => eq(cols.id, BigInt(proposalId)),
    with: {
      votes: {
        orderBy: (cols, { desc }) => [desc(cols.weight)],
      },
    },
  })

  if (!prop) {
    return c.json({ error: 'Proposal not found' }, 404)
  }

  const status = getPropStatus(prop)
  const quorumReached = getPropQuorumReached(prop)

  const enhancedProposal = replaceBigInts(
    {
      status,
      quorumReached,
      ...prop,
    },
    (v) => String(v)
  )

  return c.json(enhancedProposal)
})

export default app
