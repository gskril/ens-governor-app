/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public URL of the indexer API */
  readonly VITE_INDEXER_URL: string
  readonly VITE_ETH_RPC_URL?: string
  readonly VITE_WALLETCONNECT_ID?: string
  /** Set by vite.config.ts */
  readonly VITE_BUILD_ID: string
  /** Adds a scriptable mock wallet for local testing. Never set in production. */
  readonly VITE_MOCK_WALLET?: string
  readonly VITE_MOCK_WALLET_ACCOUNT?: string
  readonly VITE_MOCK_WALLET_RPC_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
