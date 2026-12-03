import { http } from 'viem'
import { type CreateConnectorFn, createConfig } from 'wagmi'
import { mainnet } from 'wagmi/chains'
import { coinbaseWallet, injected, walletConnect } from 'wagmi/connectors'

const WALLETCONNECT_ID = import.meta.env.VITE_WALLETCONNECT_ID

export const APP_NAME = 'ENS DAO Governance'

/** Connector ids that aren't browser extensions, see `useWalletOptions` */
export const WALLETCONNECT_CONNECTOR_ID = 'walletConnect'
export const COINBASE_CONNECTOR_ID = 'coinbaseWalletSDK'
/** The generic `window.ethereum` connector, for wallets without EIP-6963 */
export const INJECTED_CONNECTOR_ID = 'injected'

const connectors: CreateConnectorFn[] = [
  // Browser wallets announce themselves through EIP-6963 and are added
  // automatically. This catches the ones that don't, like in-app browsers.
  injected(),
  coinbaseWallet({
    appName: APP_NAME,
    appLogoUrl: 'https://dao.ens.gregskril.com/img/logo-square.svg',
  }),
]

if (WALLETCONNECT_ID) {
  connectors.push(
    walletConnect({
      projectId: WALLETCONNECT_ID,
      metadata: {
        name: APP_NAME,
        description: 'View and participate in the governance of ENS DAO',
        url: 'https://dao.ens.gregskril.com',
        icons: ['https://dao.ens.gregskril.com/img/logo-square.svg'],
      },
    })
  )
} else {
  console.warn('VITE_WALLETCONNECT_ID is not set, WalletConnect is disabled')
}

export const wagmiConfig = createConfig({
  chains: [mainnet],
  connectors,
  // A proposal page looks up the ENS name of every voter, which can be
  // hundreds of calls. Wagmi groups calls into Multicall3 calls, which works
  // with any RPC provider (unlike JSON-RPC batching, below), but by default
  // only fits about 4 lookups in each. This fits about 50, and waits a moment
  // so the lookups from one render go out together: 13 requests instead of
  // 238 for a proposal with 482 votes.
  batch: {
    multicall: {
      batchSize: 16_384,
      wait: 16,
    },
  },
  transports: {
    [mainnet.id]: http(import.meta.env.VITE_ETH_RPC_URL, {
      // Some RPC providers don't support batch requests
      // If you can enable it, you'll get improved performance on ENS lookups
      batch: false,
    }),
  },
})

declare module 'wagmi' {
  interface Register {
    config: typeof wagmiConfig
  }
}
