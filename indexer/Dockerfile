# Build from the repository root: docker build -f indexer/Dockerfile .
FROM oven/bun:1.4-slim AS bun

FROM node:22-slim
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
RUN npm install -g pnpm@10.15.1

WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY app/package.json app/
COPY indexer/package.json indexer/
RUN pnpm install --frozen-lockfile --prod --filter indexer

COPY indexer indexer
WORKDIR /repo/indexer
ENV NODE_ENV=production
# Exec form, so SIGTERM reaches the process and it releases its tables for the next deploy.
CMD ["bun", "src/index.ts"]
