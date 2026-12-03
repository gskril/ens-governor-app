/**
 * A browser wallet for local testing, enabled with `VITE_MOCK_WALLET=true`.
 *
 * It announces itself over EIP-6963 like a real extension, so the app's own
 * connect flow is what gets exercised. Every prompt a real wallet would show
 * is answered by flags on `window.mockWallet`, which tests and the console
 * can flip:
 *
 *   mockWallet.rejectNext('connect' | 'switch' | 'transaction')
 *   mockWallet.setChain(10)       // the wallet changes networks on its own
 *   mockWallet.setAccount('0x..') // the wallet changes accounts
 *   mockWallet.disconnectFromWallet()
 *
 * Transactions are sent unsigned with `eth_sendTransaction`, which only works
 * against a node that impersonates accounts, like `anvil --auto-impersonate`
 * pointed at by `VITE_MOCK_WALLET_RPC_URL`. Reads go to the same node.
 */

type Listener = (...args: unknown[]) => void
type Prompt = 'connect' | 'switch' | 'transaction'

const SUPPORTED_CHAINS = new Set([1, 10, 8453, 11155111])
const DEFAULT_ACCOUNT = '0xb8c2C29ee19D8307cb7255e1Cd9CbDE883A267d5'

const ICON =
  'data:image/svg+xml;base64,' +
  btoa(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#f97316"/><text x="16" y="22" font-size="16" text-anchor="middle" fill="white" font-family="sans-serif">M</text></svg>'
  )

class ProviderRpcError extends Error {
  constructor(
    readonly code: number,
    message: string
  ) {
    super(message)
  }
}

export class MockWallet {
  account: string
  chainId: number
  /** Whether the site has permission, which real wallets remember across reloads */
  private _connected = false
  get connected() {
    return this._connected
  }
  set connected(value: boolean) {
    this._connected = value
    this.onChange?.()
  }
  /** Called when state that a real wallet would remember changes */
  onChange?: () => void
  rpcUrl: string
  /** How long the wallet takes to answer prompts, to see pending states */
  delayMs = 400
  private rejections = new Set<Prompt>()
  private listeners = new Map<string, Set<Listener>>()
  readonly requests: { method: string; params?: unknown }[] = []

  constructor({
    account,
    chainId,
    rpcUrl,
  }: {
    account: string
    chainId: number
    rpcUrl: string
  }) {
    this.account = account
    this.chainId = chainId
    this.rpcUrl = rpcUrl
  }

  // Test controls

  rejectNext(prompt: Prompt) {
    this.rejections.add(prompt)
  }

  setChain(chainId: number) {
    this.chainId = chainId
    this.onChange?.()
    this.emit('chainChanged', toHex(chainId))
  }

  setAccount(account: string) {
    this.account = account
    if (this.connected) this.emit('accountsChanged', [account])
  }

  disconnectFromWallet() {
    this.connected = false
    this.emit('accountsChanged', [])
  }

  // EIP-1193

  on(event: string, listener: Listener) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set())
    this.listeners.get(event)!.add(listener)
    return this
  }

  removeListener(event: string, listener: Listener) {
    this.listeners.get(event)?.delete(listener)
    return this
  }

  private emit(event: string, ...args: unknown[]) {
    this.listeners.get(event)?.forEach((listener) => listener(...args))
  }

  private async prompt(prompt: Prompt) {
    await new Promise((resolve) => setTimeout(resolve, this.delayMs))
    if (this.rejections.delete(prompt)) {
      throw new ProviderRpcError(4001, 'User rejected the request.')
    }
  }

  async request({
    method,
    params,
  }: {
    method: string
    params?: unknown[]
  }): Promise<unknown> {
    this.requests.push({ method, params })

    switch (method) {
      case 'eth_requestAccounts': {
        if (!this.connected) {
          await this.prompt('connect')
          this.connected = true
          this.emit('connect', { chainId: toHex(this.chainId) })
          this.emit('accountsChanged', [this.account])
        }
        return [this.account]
      }

      case 'eth_accounts':
        return this.connected ? [this.account] : []

      case 'eth_chainId':
        return toHex(this.chainId)

      case 'net_version':
        return String(this.chainId)

      case 'wallet_requestPermissions':
        await this.request({ method: 'eth_requestAccounts' })
        return [{ parentCapability: 'eth_accounts' }]

      case 'wallet_revokePermissions':
        this.connected = false
        return null

      case 'wallet_switchEthereumChain': {
        const chainId = Number((params?.[0] as { chainId: string }).chainId)
        await this.prompt('switch')
        if (!SUPPORTED_CHAINS.has(chainId)) {
          throw new ProviderRpcError(4902, 'Unrecognized chain ID.')
        }
        this.setChain(chainId)
        return null
      }

      case 'eth_sendTransaction': {
        if (!this.connected) throw new ProviderRpcError(4100, 'Unauthorized')
        await this.prompt('transaction')
        if (this.chainId !== 1) {
          throw new ProviderRpcError(
            -32000,
            'The mock wallet only sends transactions on mainnet'
          )
        }
        return this.rpc(method, params)
      }

      default:
        if (this.chainId !== 1) {
          throw new ProviderRpcError(
            4200,
            `The mock wallet can't read chain ${this.chainId}`
          )
        }
        return this.rpc(method, params)
    }
  }

  private async rpc(method: string, params?: unknown[]) {
    const response = await fetch(this.rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: Date.now(),
        method,
        params: params ?? [],
      }),
    })
    const json = await response.json()
    if (json.error)
      throw new ProviderRpcError(json.error.code, json.error.message)
    return json.result
  }
}

function toHex(value: number) {
  return `0x${value.toString(16)}`
}

declare global {
  interface Window {
    mockWallet?: MockWallet
  }
}

export function installMockWallet() {
  const wallet = new MockWallet({
    account: import.meta.env.VITE_MOCK_WALLET_ACCOUNT ?? DEFAULT_ACCOUNT,
    chainId: 1,
    rpcUrl:
      import.meta.env.VITE_MOCK_WALLET_RPC_URL ??
      import.meta.env.VITE_ETH_RPC_URL ??
      'http://127.0.0.1:8545',
  })

  const detail = Object.freeze({
    info: {
      uuid: '5c0b6a8e-6d38-4b52-9a37-2a3a6f0d6f1e',
      name: 'Mock Wallet',
      icon: ICON,
      rdns: 'dev.mock.wallet',
    },
    provider: wallet,
  })

  const announce = () =>
    window.dispatchEvent(
      new CustomEvent('eip6963:announceProvider', { detail })
    )

  // Remember the connection and network across reloads, like a real wallet
  const STORAGE_KEY = 'mock-wallet'
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null')
    if (saved) {
      wallet.chainId = saved.chainId
      wallet.connected = saved.connected
    }
  } catch {}
  wallet.onChange = () =>
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ chainId: wallet.chainId, connected: wallet.connected })
    )

  window.addEventListener('eip6963:requestProvider', announce)
  announce()
  window.mockWallet = wallet

  console.info('[mock wallet] installed', wallet.account, wallet.rpcUrl)
  return wallet
}
