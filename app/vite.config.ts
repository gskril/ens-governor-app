/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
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

/**
 * Writes `.br` and `.gz` copies of text assets next to the originals, so the
 * server can send them compressed without spending CPU on every request
 * (served with `precompressed` in server/index.ts).
 */
function precompress(): Plugin {
  let outDir = 'dist'
  return {
    name: 'precompress',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir
    },
    async closeBundle() {
      const files = await readdir(outDir, { recursive: true })
      await Promise.all(
        files
          .filter((file) =>
            /\.(js|css|svg|json|txt|xml|webmanifest)$/.test(file)
          )
          .map(async (file) => {
            const path = join(outDir, file)
            const content = await readFile(path)
            if (content.length < 1024) return
            await writeFile(
              `${path}.br`,
              brotliCompressSync(content, {
                params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
              })
            )
            await writeFile(`${path}.gz`, gzipSync(content, { level: 9 }))
          })
      )
    },
  }
}

export default defineConfig({
  plugins: [react(), devHead(), precompress()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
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
