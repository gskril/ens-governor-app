import { serveStatic } from 'hono/bun'
import { join } from 'node:path'

import { createApp } from './app'

const DIST = process.env.DIST_DIR ?? join(import.meta.dir, '../dist')

const indexerUrl = process.env.VITE_INDEXER_URL
if (!indexerUrl) throw new Error('Set VITE_INDEXER_URL')

const app = createApp({
  template: await Bun.file(join(DIST, 'index.html')).text(),
  indexerUrl,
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
