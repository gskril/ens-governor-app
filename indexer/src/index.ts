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

// Exit on fatal errors (no usable RPC, RPC outage, deep reorg, lost lease) so Railway restarts the service.
const die = (e: Error) => {
  console.error(`indexer failed: ${e.message}`)
  process.exit(1)
}
indexer.done.catch(die)
await indexer.start().catch(die)
