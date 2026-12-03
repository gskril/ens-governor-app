import { serveStatic } from 'hono/bun'
import { join } from 'node:path'

import { createApp } from './app'

const DIST = process.env.DIST_DIR ?? join(import.meta.dir, '../dist')

const publicIndexerUrl = process.env.VITE_INDEXER_URL ?? ''
if (!URL.canParse(publicIndexerUrl)) {
  throw new Error(
    'VITE_INDEXER_URL must be a full URL, like https://indexer.example.com'
  )
}

const app = createApp({
  template: await Bun.file(join(DIST, 'index.html')).text(),
  // Faster over Railway's private network, when it's set
  indexerUrl: process.env.INDEXER_URL || publicIndexerUrl,
  publicIndexerUrl,
  serveStatic: serveStatic({ root: DIST }),
})

const server = Bun.serve({
  port: Number(process.env.PORT ?? 3000),
  fetch: app.fetch,
})

console.log(`App listening on ${server.url}`)

process.on('SIGTERM', () => {
  void server.stop().finally(() => process.exit(0))
})
