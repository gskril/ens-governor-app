# Indexer

This indexer uses [evm-indexer](https://github.com/gskril/evm-indexer) to index events from the [governor.ensdao.eth](https://etherscan.io/address/0x323A76393544d5ecca80cd6ef2A560C6a395b7E3) smart contract and serves them over a small [Hono](https://hono.dev) REST API.

- `indexer.config.ts` - chain, contract and database config
- `schema.ts` - tables
- `src/Governor.ts` - event handlers
- `src/api/index.ts` - HTTP routes

## Endpoints

- `/proposals` - List of the 50 latest DAO proposals
- `/proposals/:id` - Details for a specific proposal, including all votes
- `/status` - Latest indexed block per chain (same shape as Ponder's `/status`)
- `/ready` - `200` once the historical backfill is complete, `503` before that
- `/health` - `200` while the server is up

## Local development

Clone this repo and install dependencies from the root directory:

```bash
pnpm install
```

`evm-indexer` is installed from a private GitHub repo over SSH, so you need SSH access to `gskril/evm-indexer`.

Navigate to the `indexer` directory and set up your environment variables:

```bash
cd indexer
cp .env.example .env.local
```

Run the dev server (restarts on file changes):

```bash
pnpm dev
```

Open [http://localhost:42069](http://localhost:42069) in your browser and navigate to one of the endpoints listed above.

Use `pnpm start` to run without file watching.

## Database

Without `DATABASE_URL`, data is stored in an embedded [PGlite](https://pglite.dev) database at `.data/pglite` (override with `PGLITE_DIR`). Set `DATABASE_URL` to use Postgres instead, and optionally `DATABASE_SCHEMA` to put the tables in a schema other than `public`.

Changing the schema, contract config or `END_BLOCK` re-indexes from scratch. Cached RPC responses are kept, so a re-index doesn't repeat finalized RPC calls.

## Snapshot to a fixed block

To index up to a given block and dump every table to JSON (one `<table>.json` per table, rows ordered by primary key, numeric columns as strings, plus `_manifest.json` with row counts and hashes):

```bash
END_BLOCK=26508000 PGLITE_DIR=/tmp/ens-snapshot pnpm snapshot /tmp/ens-snapshot-tables
```

The command exits once the tables are written. Use a fresh `PGLITE_DIR` (or `DATABASE_URL`) to index from scratch.
