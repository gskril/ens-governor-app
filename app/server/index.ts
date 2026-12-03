import { serveStatic } from 'hono/bun'
import { join } from 'node:path'

import { createApp } from './app'

const DIST = process.env.DIST_DIR ?? join(import.meta.dir, '../dist')

const publicIndexerUrl = process.env.VITE_INDEXER_URL
// Railway's private network, when the app runs next to the indexer
const indexerUrl = process.env.INDEXER_URL || publicIndexerUrl

if (!indexerUrl) {
  throw new Error('Set INDEXER_URL or VITE_INDEXER_URL')
}

const app = createApp({
  template: await Bun.file(join(DIST, 'index.html')).text(),
  indexerUrl,
  publicIndexerUrl,
  // Uses the .br and .gz files written at build time (vite.config.ts)
  serveStatic: serveStatic({ root: DIST, precompressed: true }),
})

const server = Bun.serve({
  port: Number(process.env.PORT ?? 3000),
  fetch: app.fetch,
})

console.log(`App listening on ${server.url}`)

process.on('SIGTERM', () => {
  void server.stop().finally(() => process.exit(0))
})
