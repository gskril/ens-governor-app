/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { type Plugin, defineConfig } from 'vite'

import { renderPage } from './server/head.ts'

/** The dev server uses the default head tags. In production the server fills them in. */
function devHead(): Plugin {
  return {
    name: 'dev-head',
    apply: 'serve',
    transformIndexHtml: (html) => renderPage(html),
  }
}

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react(), devHead()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  // `vite build --ssr server/index.ts` bundles the server with everything it
  // imports, so the production image doesn't need node_modules
  build: isSsrBuild ? { outDir: 'dist-server', copyPublicDir: false } : {},
  ssr: { noExternal: true },
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    // The first test in a file also loads the app, which is slow under load
    testTimeout: 15_000,
    env: {
      VITE_INDEXER_URL: 'https://indexer.test',
      VITE_ETH_RPC_URL: 'https://rpc.test',
    },
    css: false,
  },
}))
