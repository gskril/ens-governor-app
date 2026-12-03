# Indexer

Indexes the [governor.ensdao.eth](https://etherscan.io/address/0x323A76393544d5ecca80cd6ef2A560C6a395b7E3) contract and serves the API the app reads. Built on [evm-indexer](https://github.com/gskril/evm-indexer) and runs on [Bun](https://bun.sh).

## Endpoints

- `/proposals`: the 50 latest DAO proposals, newest first
- `/proposals/:id`: one proposal, with all of its votes sorted by weight
- `/health`, `/ready`, `/status`: indexer health. `/ready` returns 200 once the data has caught up to the chain head; `/status` shows per-chain progress.

Data endpoints return 503 until the first sync reaches the chain head.

The app calls the API from the browser, so every response allows any origin (CORS). Data responses are cached by Railway's CDN for 10 seconds (`s-maxage=10, stale-while-revalidate=60`), and served stale for up to 10 minutes if the indexer errors. Health checks, the 503 and errors are never cached.

## Layout

- `src/schema.ts`: tables. The response types in `src/types.ts` derive from it; the app imports them as `indexer/types`.
- `src/indexer.ts`: chain, database and contract config
- `src/Governor.ts`: event handlers
- `src/api/index.ts`: HTTP routes (Hono), reading the tables through a typed Kysely instance (`indexer.db`)
- `contracts/`: the governor's address and ABI, also used by the app

## Local development

Install [Bun](https://bun.sh) 1.4 or later, then install dependencies from the repository root:

```bash
pnpm install
cd indexer
cp .env.example .env.local
pnpm dev
```

Bun loads `.env.local` automatically. Without `DATABASE_URL`, data goes to a SQLite file (`indexer.db`). A full sync from the governor's deploy block takes about a minute on Alchemy.

Open [http://localhost:42069/proposals](http://localhost:42069/proposals). Point the app at it with `VITE_INDEXER_URL=http://localhost:42069`.

Run the API tests with `pnpm test`.

## Deploying (Railway)

The service builds with [`Dockerfile`](./Dockerfile) (Node for `pnpm install`, Bun to run). Its settings live on the Railway service:

1. Create a service from this repository. Keep the root directory at the repository root (the build needs the workspace lockfile) and set the Dockerfile path to `indexer/Dockerfile`. Watch paths: `indexer/**`, `package.json`, `pnpm-lock.yaml`.
2. Add a Postgres service and set the variables below. Don't attach a volume: Railway doesn't overlap deploys of a service with a volume.
3. Turn on CDN caching for the service (Settings → Edge, or `railway cdn enable`). The API sends its own `Cache-Control` headers.
4. Set the healthcheck to `/ready` with a 30 minute timeout, which covers the initial backfill. Set overlap to 60 s and draining to 30 s. Each new deploy builds its own tables while the previous one keeps serving, then takes over the views once it has caught up; the overlap keeps the old one up through the switch.

| Variable | Value |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `MAINNET_RPC_URL` | Mainnet archive RPC (required) |
| `MAINNET_RPC_URL_FALLBACK` | Second archive RPC (optional) |
| `MAINNET_WS_URL` | Mainnet websocket RPC (optional) |
| `DATABASE_SCHEMA` | Postgres schema (optional, default `ens_governor`) |

A deploy with changed handlers or schema reindexes into new tables from the raw-log cache, without refetching logs. Bump `version` in `src/indexer.ts` when only `src/utils.ts` or the ABI change: the build id can't see imported helpers.
