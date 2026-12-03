import { Hono } from 'hono'
import { cors } from 'hono/cors'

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

/**
 * Responses are the same for everyone, so Railway's CDN serves them from the edge (enable it on
 * the service). Browsers always revalidate, since the app keeps its own cache.
 */
export const CACHE = {
  /** New votes show up within ~10 s. Stale data beats an error while the indexer restarts. */
  data: 'public, max-age=0, s-maxage=10, stale-while-revalidate=60, stale-if-error=600',
  /** A proposal that doesn't exist yet might be created soon */
  missing: 'public, max-age=0, s-maxage=10',
  /** Health checks and errors must always reach the origin */
  none: 'no-store',
} as const

export const app = new Hono()

// The app calls the API from the browser. No cookies or auth are involved, so any origin will do,
// and a wildcard keeps responses cacheable without `Vary: Origin`.
app.use('*', cors({ origin: '*', allowMethods: ['GET', 'HEAD', 'OPTIONS'] }))

// /health, /ready and /status come from the indexer.
for (const path of ['/health', '/ready', '/status']) {
  app.get(path, async (c) => {
    const res = (await indexer.fetch(c.req.raw))!
    const headers = new Headers(res.headers)
    headers.set('Cache-Control', CACHE.none)
    return new Response(res.body, { status: res.status, headers })
  })
}

// The views exist once the first build has caught up to the chain head.
app.use('*', async (c, next) => {
  if (!indexer.status().liveBuild) {
    c.header('Cache-Control', CACHE.none)
    return c.json({ error: 'Indexer is still syncing' }, 503)
  }
  await next()
})

app.onError((error, c) => {
  console.error(error)
  c.header('Cache-Control', CACHE.none)
  return c.json({ error: 'Internal server error' }, 500)
})

app.notFound((c) => {
  c.header('Cache-Control', CACHE.missing)
  return c.json({ error: 'Not found' }, 404)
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

  c.header('Cache-Control', CACHE.data)
  return c.json(body)
})

app.get('/proposals/:proposalId', async (c) => {
  let proposalId: bigint
  try {
    proposalId = BigInt(c.req.param('proposalId'))
  } catch {
    c.header('Cache-Control', CACHE.missing)
    return c.json({ error: 'Invalid proposal id' }, 400)
  }

  const prop = await indexer.db
    .selectFrom('proposal')
    .selectAll()
    .where('id', '=', proposalId)
    .executeTakeFirst()

  if (!prop) {
    c.header('Cache-Control', CACHE.missing)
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

  c.header('Cache-Control', CACHE.data)
  return c.json(body)
})
