import { useMemo } from 'react'
import { type Connector, useConnectors } from 'wagmi'

import {
  COINBASE_CONNECTOR_ID,
  INJECTED_CONNECTOR_ID,
  WALLETCONNECT_CONNECTOR_ID,
} from '@/lib/web3'

export type WalletOption = {
  connector: Connector
  name: string
  /** Data URI from EIP-6963, or undefined for the built in options */
  icon?: string
  kind: 'browser' | 'walletconnect' | 'coinbase'
}

const COINBASE_EXTENSION_RDNS = 'com.coinbase.wallet'

/**
 * The wallets to offer, in order: browser extensions first (they're one click
 * away), then the ones that work through a QR code or popup.
 */
export function useWalletOptions(): WalletOption[] {
  const connectors = useConnectors()

  return useMemo(() => {
    // EIP-6963 wallets are added by wagmi with their rdns as the id
    const discovered = connectors.filter(
      (c) => c.type === 'injected' && c.id !== INJECTED_CONNECTOR_ID
    )

    const options: WalletOption[] = discovered.map((connector) => ({
      connector,
      name: connector.name,
      icon: connector.icon,
      kind: 'browser',
    }))

    // Only fall back to window.ethereum when nothing announced itself, or the
    // same wallet would show up twice
    const generic = connectors.find((c) => c.id === INJECTED_CONNECTOR_ID)
    if (
      generic &&
      discovered.length === 0 &&
      typeof window !== 'undefined' &&
      // wagmi 3 no longer declares `window.ethereum` globally
      (window as { ethereum?: unknown }).ethereum
    ) {
      options.push({
        connector: generic,
        name: 'Browser Wallet',
        kind: 'browser',
      })
    }

    const walletConnect = connectors.find(
      (c) => c.id === WALLETCONNECT_CONNECTOR_ID
    )
    if (walletConnect) {
      options.push({
        connector: walletConnect,
        name: 'WalletConnect',
        kind: 'walletconnect',
      })
    }

    // The extension already covers Coinbase Wallet when it's installed
    const coinbase = connectors.find((c) => c.id === COINBASE_CONNECTOR_ID)
    if (coinbase && !discovered.some((c) => c.id === COINBASE_EXTENSION_RDNS)) {
      options.push({
        connector: coinbase,
        name: 'Coinbase Wallet',
        kind: 'coinbase',
      })
    }

    return options
  }, [connectors])
}
