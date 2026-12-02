import { createIndexer } from '@gregskril/evm-indexer'

import { GovernorContract } from '../contracts'
import { schema } from './schema'

const env = process.env

const rpc = [env.MAINNET_RPC_URL, env.MAINNET_RPC_URL_FALLBACK].filter(
  (url): url is string => !!url
)
if (rpc.length === 0) throw new Error('MAINNET_RPC_URL is required')

export const indexer = createIndexer({
  chains: {
    mainnet: { id: 1, rpc, ws: env.MAINNET_WS_URL || undefined },
  },
  // Postgres in production, a SQLite file otherwise.
  database: env.DATABASE_URL || env.DATABASE_PATH || 'indexer.db',
  // Postgres schema for the tables and views.
  databaseSchema: env.DATABASE_SCHEMA || 'ens_governor',
  // Bump when something handlers import (utils.ts, the ABI) changes the indexed data:
  // the build id only hashes handler source.
  version: '1',
  schema,
  contracts: {
    Governor: {
      chain: 'mainnet',
      abi: GovernorContract.abi,
      address: GovernorContract.address,
      startBlock: GovernorContract.startBlock,
    },
  },
})
