import './Governor'
import { app } from './api'
import { indexer } from './indexer'

const server = Bun.serve({
  port: Number(process.env.PORT ?? 42069),
  fetch: app.fetch,
})
console.log(`API listening on ${server.url}`)

// Release this process's lease on shutdown so the next deploy can take over its tables.
process.on('SIGTERM', () => {
  void server.stop()
  void indexer.close().finally(() => process.exit(0))
})

await indexer.start()
