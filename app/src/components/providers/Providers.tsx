import { type QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { WagmiProvider } from 'wagmi'

import { FrameSDKProvider } from '@/components/providers/FrameSDKProvider'
import { WalletModalProvider } from '@/components/wallet/WalletModal'
import { wagmiConfig } from '@/lib/web3'

export function Providers({
  queryClient,
  children,
}: {
  queryClient: QueryClient
  children: React.ReactNode
}) {
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <WalletModalProvider>
          <FrameSDKProvider>{children}</FrameSDKProvider>
        </WalletModalProvider>
      </QueryClientProvider>
    </WagmiProvider>
  )
}
