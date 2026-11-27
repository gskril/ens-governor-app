import { serve } from '@hono/node-server'

import { indexer } from '../indexer.config'
import './Governor'
import app from './api'

await indexer.start()

const port = Number(process.env.PORT || 42069)
const server = serve({ fetch: app.fetch, port }, (info) => {
  indexer.logger.info(`Server listening on http://localhost:${info.port}`)
})

async function shutdown() {
  server.close()
  await indexer.stop()
  process.exit(0)
}

process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
