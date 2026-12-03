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

function render() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Providers queryClient={queryClient}>
        <RouterProvider router={router} />
      </Providers>
    </StrictMode>
  )
}

// A scriptable wallet for local testing. The flag is replaced at build time,
// so production builds leave the mock out entirely.
if (import.meta.env.VITE_MOCK_WALLET === 'true') {
  import('@/dev/mockWallet').then((mod) => {
    mod.installMockWallet()
    render()
  })
} else {
  render()
}
