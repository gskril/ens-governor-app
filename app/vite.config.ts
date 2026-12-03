/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { type Plugin, defineConfig } from 'vite'

import { injectHead } from './server/head.ts'

/**
 * In production the server fills in the head tags per page (server/head.ts).
 * The dev server uses the defaults, and the build keeps the placeholder for
 * the server to replace.
 */
function devHead(): Plugin {
  return {
    name: 'dev-head',
    apply: 'serve',
    transformIndexHtml: (html) => injectHead(html),
  }
}

export default defineConfig({
  plugins: [react(), devHead()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  define: {
    // Persisted query caches from an older build are thrown away
    'import.meta.env.VITE_BUILD_ID': JSON.stringify(
      process.env.RAILWAY_GIT_COMMIT_SHA ?? String(Date.now())
    ),
  },
  build: {
    rollupOptions: {
      output: {
        // Wallet and markdown code changes less often than the app, so it
        // stays cached across deploys
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (
            /[\\/](wagmi|@wagmi|viem|ox|abitype|@noble|@scure)[\\/]/.test(id)
          ) {
            return 'web3'
          }
          if (/[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'react'
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    env: {
      VITE_INDEXER_URL: 'https://indexer.test',
      VITE_ETH_RPC_URL: 'https://rpc.test',
    },
    css: false,
  },
})
