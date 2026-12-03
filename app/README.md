# App

The frontend for the [indexer](../indexer/README.md). It lets you view all past proposals and participate in active ones.

It's a single-page React app built with [Vite](https://vite.dev), plus a small [Hono](https://hono.dev) server on [Bun](https://bun.sh) that serves the build and fills in each page's title and link preview tags.

## How it works

- **Data** comes straight from the indexer in the browser, through [React Query](https://tanstack.com/query). Responses are fresh for 10 seconds and kept in memory while you browse. If the indexer can't be reached, pages show an error with a retry button, or keep showing what was already loaded with a note that it couldn't refresh. Hovering a proposal starts loading it.
- **Routing** is [TanStack Router](https://tanstack.com/router): `/` and `/proposal/$id`. The proposal page is loaded on demand, so the home page doesn't download markdown rendering or calldata decoding.
- **Wallets** use [wagmi](https://wagmi.sh) with our own connect modal (`src/components/wallet`). Browser extensions are discovered through EIP-6963; WalletConnect and Coinbase Wallet are also offered.
- **The server** (`server/`) fills in `index.html` for each page:

  - the `<title>`, description, Open Graph and Twitter tags, since link preview crawlers don't run JavaScript;
  - the page's content in `#root`, for search engines and AI crawlers. It's rendered with the app's own components (`HomeHeader`, `ProposalTable`, `ProposalLayout`, `ProposalMarkdown`) and the same data, as a visitor without a wallet would see it, so it shows while the JavaScript loads and nothing moves when the app replaces it. The app waits up to 3 seconds for the page's data before replacing it (`src/main.tsx`);
  - a `<link rel="preload">` so the browser starts fetching the page's data before the JavaScript loads.

  It also serves `/sitemap.xml` and `/robots.txt`, and the build with brotli/gzip copies written at build time. Pages are the same for everyone, so they're cached at the edge by Railway's CDN. `pnpm build` bundles the server and everything it imports into `dist-server/index.js`.

## Local development

Clone this repo and install dependencies from the root directory:

```bash
pnpm install
```

Navigate to the `app` directory and set up your environment variables:

```bash
cd app
cp .env.example .env.local
```

Run the dev server:

```bash
pnpm dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser to see the result.

To run the production server locally:

```bash
pnpm build
VITE_INDEXER_URL=http://localhost:42069 pnpm start
```

### Testing

```bash
pnpm test       # unit and component tests (Vitest)
pnpm typecheck
```

Component tests render the whole app against a stubbed indexer and a scripted wallet (`src/test/utils.tsx`).

For manual testing, `VITE_MOCK_WALLET=true` adds a "Mock Wallet" to the connect modal. Every prompt a real wallet would show is answered by flags on `window.mockWallet`, so you can try rejections, network switches and disconnects from the console. Pointed at an [Anvil](https://getfoundry.sh/anvil) mainnet fork with `--auto-impersonate`, it sends real transactions on the fork. See `.env.example` and `src/dev/mockWallet.ts`.

## Deploying (Railway)

The service builds with [`Dockerfile`](./Dockerfile). Keep the root directory at the repository root (the build needs the workspace lockfile), set the Dockerfile path to `app/Dockerfile`, and set the watch paths to `app/**`, `indexer/src/types.ts`, `indexer/contracts/**`, `package.json` and `pnpm-lock.yaml`.

Turn on CDN caching for the service (Settings → Edge, or `railway cdn enable`). The server sends the `Cache-Control` headers; Railway purges cached HTML on each deploy.

| Variable                | Value                                                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| `VITE_INDEXER_URL`      | Public URL of the indexer (build time)                                                                     |
| `VITE_ETH_RPC_URL`      | Mainnet RPC for browsers (build time)                                                                      |
| `VITE_WALLETCONNECT_ID` | WalletConnect project id (build time)                                                                      |
| `INDEXER_URL`           | Private URL of the indexer, e.g. `http://${{indexer.RAILWAY_PRIVATE_DOMAIN}}:${{indexer.PORT}}` (optional) |

The healthcheck path is `/health`.
