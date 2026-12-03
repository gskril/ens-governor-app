# Build from the repository root: docker build -f app/Dockerfile .
FROM oven/bun:1.4-slim AS bun

FROM node:22-slim AS build
RUN npm install -g pnpm@10.15.1
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY app/package.json app/
COPY indexer/package.json indexer/
RUN pnpm install --frozen-lockfile --filter app...

COPY indexer indexer
COPY app app
WORKDIR /repo/app
# VITE_* variables are baked into the bundle, so they're needed at build time.
# Railway passes service variables to Dockerfile builds as build args.
ARG VITE_INDEXER_URL
ARG VITE_ETH_RPC_URL
ARG VITE_WALLETCONNECT_ID
ARG RAILWAY_GIT_COMMIT_SHA
RUN pnpm build

# The server only needs Hono and the build output
FROM oven/bun:1.4-slim
WORKDIR /app
COPY --from=build /repo/app/dist dist
COPY --from=build /repo/app/server server
RUN bun add hono@4.13.23
ENV NODE_ENV=production
# Exec form, so SIGTERM reaches the process
CMD ["bun", "server/index.ts"]
