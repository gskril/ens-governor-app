// import { farcasterFrame } from '@farcaster/frame-wagmi-connector'
import { getDefaultWallets } from '@rainbow-me/rainbowkit'
import { createConfig, http } from 'wagmi'
import { mainnet } from 'wagmi/chains'

const WALLETCONNECT_ID = process.env.NEXT_PUBLIC_WALLETCONNECT_ID

if (!WALLETCONNECT_ID) {
  throw new Error('Missing NEXT_PUBLIC_WALLETCONNECT_ID')
}

const { connectors } = getDefaultWallets({
  appName: '',
  projectId: WALLETCONNECT_ID,
})

const chains = [mainnet] as const

export const wagmiConfig = createConfig({
  chains,
  // connectors: [...connectors, farcasterFrame()],
  // createConfig calls setup() on every connector, which makes each
  // WalletConnect-based wallet init its own WalletConnect Core. Skip that on the
  // server, where wallets are never used and it only spams the logs.
  connectors: typeof window === 'undefined' ? [] : [...connectors],
  ssr: true,
  transports: {
    [mainnet.id]: http(process.env.NEXT_PUBLIC_ETH_RPC_URL, {
      // Some RPC providers don't support batch requests
      // If you can enable it, you'll get improved performance on ENS lookups
      batch: false,
    }),
  },
})
