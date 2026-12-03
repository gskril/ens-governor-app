/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import { type Plugin, defineConfig } from 'vite'

import { renderPage } from './server/head.ts'

/**
 * In production the server fills in the head tags per page (server/head.ts).
 * The dev server uses the defaults, and the build keeps the placeholder for
 * the server to replace.
 */
function devHead(): Plugin {
  return {
    name: 'dev-head',
    apply: 'serve',
    transformIndexHtml: (html) => renderPage(html),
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
    // Only the browser build is served as static files
    apply: (_, env) => env.command === 'build' && !env.isSsrBuild,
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

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react(), devHead(), precompress()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: isSsrBuild
    ? {
        // `vite build --ssr server/index.ts` bundles the server and the
        // components it renders into one file, so the production image
        // doesn't need node_modules
        outDir: 'dist-server',
        copyPublicDir: false,
        target: 'esnext',
        minify: false,
      }
    : {
        rollupOptions: {
          output: {
            // Wallet and markdown code changes less often than the app, so
            // it stays cached across deploys
            manualChunks(id: string) {
              if (!id.includes('node_modules')) return
              if (
                /[\\/](wagmi|@wagmi|viem|ox|abitype|@noble|@scure)[\\/]/.test(
                  id
                )
              ) {
                return 'web3'
              }
              if (/[\\/](react|react-dom|scheduler)[\\/]/.test(id)) {
                return 'react'
              }
            },
          },
        },
      },
  ssr: {
    noExternal: true,
  },
  // React picks its production build from NODE_ENV at runtime. Bake it in
  // for the server bundle.
  define: isSsrBuild
    ? { 'process.env.NODE_ENV': JSON.stringify('production') }
    : undefined,
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    env: {
      VITE_INDEXER_URL: 'https://indexer.test',
      VITE_ETH_RPC_URL: 'https://rpc.test',
    },
    css: false,
  },
}))
