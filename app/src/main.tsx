import '@fontsource-variable/inter'
import { RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { Providers } from '@/components/providers/Providers'
import { createQueryClient, proposalQuery, proposalsQuery } from '@/lib/queries'
import { createAppRouter } from '@/router'

import './globals.css'

const queryClient = createQueryClient()
const router = createAppRouter(queryClient)

/** Longest to keep the server's version of the page up while data loads */
const MAX_DATA_WAIT_MS = 3000

async function render() {
  const root = document.getElementById('root')!

  // The server sends the page's content in #root (server/content.tsx), which
  // React clears when it renders. Load the route's code first, and its data
  // if it's quick, so the content is replaced by the same page instead of a
  // blank screen or a loading state.
  await router.load().catch(() => {})
  if (root.hasChildNodes()) await waitForPageData()

  createRoot(root).render(
    <StrictMode>
      <Providers queryClient={queryClient}>
        <RouterProvider router={router} />
      </Providers>
    </StrictMode>
  )
}

function waitForPageData() {
  const match = router.state.matches.at(-1)
  const id = (match?.params as { id?: string } | undefined)?.id

  const data =
    match?.routeId === '/proposal/$id' && id
      ? queryClient.ensureQueryData(proposalQuery(id))
      : match?.routeId === '/'
        ? queryClient.ensureQueryData(proposalsQuery())
        : undefined

  if (!data) return
  // Errors show up in the page once it renders
  return Promise.race([
    data.catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, MAX_DATA_WAIT_MS)),
  ])
}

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
