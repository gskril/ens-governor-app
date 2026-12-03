import '@fontsource-variable/inter'
import { RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { Providers } from '@/components/providers/Providers'
import { createQueryClient } from '@/lib/queries'
import { createAppRouter } from '@/router'

import './globals.css'

const queryClient = createQueryClient()
const router = createAppRouter(queryClient)

async function render() {
  const root = document.getElementById('root')!

  // Load the page's code, and its data if that's quick, so the server's
  // version of the page is replaced by the same page and not a loading state
  await router.load().catch(() => {})
  if (root.hasChildNodes()) await Promise.race([queriesSettled(), wait(3000)])

  createRoot(root).render(
    <StrictMode>
      <Providers queryClient={queryClient}>
        <RouterProvider router={router} />
      </Providers>
    </StrictMode>
  )
}

function queriesSettled() {
  return new Promise<void>((resolve) => {
    const check = () => {
      if (queryClient.isFetching()) return
      unsubscribe()
      resolve()
    }
    const unsubscribe = queryClient.getQueryCache().subscribe(check)
    check()
  })
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// A scriptable wallet for local testing. The flag is replaced at build time,
// so production builds leave the mock out entirely.
if (import.meta.env.VITE_MOCK_WALLET === 'true') {
  import('@/dev/mockWallet').then((mod) => {
    mod.installMockWallet()
    void render()
  })
} else {
  void render()
}
