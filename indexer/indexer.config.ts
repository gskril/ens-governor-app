import { createIndexer } from 'evm-indexer'

import { GovernorContract } from './contracts'
import * as schema from './schema'

function parseBlock(name: string) {
  const value = process.env[name]
  if (!value) return undefined
  const block = Number(value)
  if (!Number.isSafeInteger(block) || block < 0) {
    throw new Error(`${name} must be a block number, got '${value}'`)
  }
  return block
}

export const indexer = createIndexer({
  chains: {
    mainnet: {
      id: 1,
      rpc: process.env.PONDER_RPC_URL_1,
      ws: process.env.PONDER_WS_URL_1 || undefined,
    },
  },
  contracts: {
    Governor: {
      ...GovernorContract,
      chain: 'mainnet',
      // Stop indexing at this block (inclusive). Unset = follow the chain tip.
      endBlock: parseBlock('END_BLOCK'),
    },
  },
  schema,
  // Postgres when DATABASE_URL is set, otherwise embedded PGlite.
  database: process.env.DATABASE_URL
    ? { kind: 'postgres', connectionString: process.env.DATABASE_URL }
    : { kind: 'pglite', directory: process.env.PGLITE_DIR || '.data/pglite' },
})
