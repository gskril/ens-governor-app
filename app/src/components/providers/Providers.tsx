import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister'
import type { QueryClient } from '@tanstack/react-query'
import {
  PersistQueryClientProvider,
  removeOldestQuery,
} from '@tanstack/react-query-persist-client'
import { WagmiProvider } from 'wagmi'

import { FrameSDKProvider } from '@/components/providers/FrameSDKProvider'
import { WalletModalProvider } from '@/components/wallet/WalletModal'
import { wagmiConfig } from '@/lib/web3'

/** Only indexer responses are worth keeping. Wallet queries hold bigints. */
const PERSISTED_QUERIES = new Set(['proposals', 'proposal'])

const persister = createSyncStoragePersister({
  storage: typeof window === 'undefined' ? undefined : safeLocalStorage(),
  key: 'ens-governor-cache',
  // Make room by dropping the least recently used proposal when storage is full
  retry: removeOldestQuery,
})

export function Providers({
  queryClient,
  children,
}: {
  queryClient: QueryClient
  children: React.ReactNode
}) {
  return (
    <WagmiProvider config={wagmiConfig}>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{
          persister,
          maxAge: 24 * 60 * 60 * 1000,
          buster: import.meta.env.VITE_BUILD_ID,
          dehydrateOptions: {
            shouldDehydrateQuery: (query) =>
              query.state.status === 'success' &&
              PERSISTED_QUERIES.has(query.queryKey[0] as string),
          },
        }}
      >
        <WalletModalProvider>
          <FrameSDKProvider>{children}</FrameSDKProvider>
        </WalletModalProvider>
      </PersistQueryClientProvider>
    </WagmiProvider>
  )
}

/** localStorage throws in some private browsing modes and sandboxed iframes */
function safeLocalStorage() {
  try {
    const storage = window.localStorage
    const key = '__ens-governor-test__'
    storage.setItem(key, key)
    storage.removeItem(key)
    return storage
  } catch {
    return undefined
  }
}
