import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import { render } from '@testing-library/react'
import { GovernorContract } from 'indexer/contracts'
import type {
  EnhancedProposalSummary,
  EnhancedProposalWithVotes,
} from 'indexer/types'
import {
  type Hex,
  decodeFunctionData,
  encodeFunctionResult,
  multicall3Abi,
} from 'viem'
import { vi } from 'vitest'
import { WagmiProvider, createConfig, custom } from 'wagmi'
import { mainnet } from 'wagmi/chains'
import { injected } from 'wagmi/connectors'

import { WalletModalProvider } from '@/components/wallet/WalletModal'
import { MockWallet } from '@/dev/mockWallet'
import { createQueryClient } from '@/lib/queries'
import { createAppRouter } from '@/router'

export const INDEXER = 'https://indexer.test'
export const ACCOUNT = '0x00000000000000000000000000000000000000aa'

export function makeSummary(
  overrides: Partial<EnhancedProposalSummary> = {}
): EnhancedProposalSummary {
  return {
    id: '1',
    title: 'Fund the thing',
    status: 'executed',
    quorumReached: true,
    descriptionHash:
      '0x0000000000000000000000000000000000000000000000000000000000000000',
    proposer: '0x0000000000000000000000000000000000000001',
    startBlock: '100',
    createdAtBlock: '90',
    createdAtTimestamp: '1700000000',
    startTimestamp: '1700000100',
    endTimestamp: '1700600000',
    queuedAtTimestamp: null,
    executedAtTimestamp: '1700700000',
    canceledAtTimestamp: null,
    quorum: '1000000000000000000000000',
    forVotes: '2000000000000000000000000',
    againstVotes: '500000000000000000000000',
    abstainVotes: '0',
    ...overrides,
  }
}

export function makeProposal(
  overrides: Partial<EnhancedProposalWithVotes> = {}
): EnhancedProposalWithVotes {
  return {
    ...makeSummary(),
    description: '## Summary\n\nThe body of the proposal.',
    targets: [],
    values: [],
    signatures: [],
    calldatas: [],
    votes: [
      {
        id: 'vote-1',
        proposalId: '1',
        voter: '0x0000000000000000000000000000000000000002',
        support: 1,
        weight: '2000000000000000000000000',
        reason: 'Looks good',
      },
    ],
    ...overrides,
  }
}

type Route = (url: URL) => Response | Promise<Response>

/**
 * Stubs `fetch` for indexer requests. Each handler gets the URL and returns a
 * response, or throws to simulate a network failure.
 */
export function mockIndexer(routes: Record<string, Route>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : input)
    const route = routes[url.pathname]
    if (!route) return Response.json({ error: 'Not found' }, { status: 404 })
    return route(url)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

export const offline: Route = () => {
  throw new TypeError('Failed to fetch')
}

/** Answers the reads the app makes, as an Ethereum node would */
export type ChainState = {
  hasVoted: boolean
  votes: bigint
  /** Makes every read fail, as when the RPC is down */
  failReads?: boolean
  /** How sent transactions turn out */
  txStatus?: 'success' | 'reverted'
}

export const TX_HASH = `0x${'ab'.repeat(32)}` as Hex

function answerCall(data: Hex, state: ChainState): Hex {
  const { functionName } = decodeFunctionData({
    abi: GovernorContract.abi,
    data,
  })
  if (functionName === 'hasVoted') {
    return encodeFunctionResult({
      abi: GovernorContract.abi,
      functionName: 'hasVoted',
      result: state.hasVoted,
    })
  }
  if (functionName === 'getVotes') {
    return encodeFunctionResult({
      abi: GovernorContract.abi,
      functionName: 'getVotes',
      result: state.votes,
    })
  }
  // Replaying a reverted vote, as wagmi does to find the reason
  throw Object.assign(new Error('execution reverted: vote already cast'), {
    code: 3,
  })
}

export function createTestChain(state: ChainState) {
  const requests: { method: string; params?: unknown }[] = []

  async function request({
    method,
    params,
  }: {
    method: string
    params?: unknown
  }): Promise<unknown> {
    requests.push({ method, params })
    if (state.failReads) throw new Error('RPC is down')

    switch (method) {
      case 'eth_chainId':
        return '0x1'
      case 'eth_blockNumber':
        return '0x100'
      case 'eth_call': {
        const [{ data, to }] = params as [{ data: Hex; to: string }]
        // useReadContracts batches through Multicall3
        if (
          to.toLowerCase() ===
          mainnet.contracts.multicall3.address.toLowerCase()
        ) {
          const { args } = decodeFunctionData({ abi: multicall3Abi, data })
          const calls = args[0] as readonly { callData: Hex }[]
          return encodeFunctionResult({
            abi: multicall3Abi,
            functionName: 'aggregate3',
            result: calls.map((call) => ({
              success: true,
              returnData: answerCall(call.callData, state),
            })),
          })
        }
        return answerCall(data, state)
      }
      case 'eth_estimateGas':
        return '0x5208'
      case 'eth_maxPriorityFeePerGas':
        return '0x1'
      case 'eth_getBlockByNumber':
        return {
          number: '0x100',
          hash: `0x${'cd'.repeat(32)}`,
          baseFeePerGas: '0x1',
          timestamp: '0x0',
          transactions: [],
        }
      case 'eth_getTransactionByHash':
        return {
          hash: TX_HASH,
          from: ACCOUNT,
          to: GovernorContract.address,
          input: '0x56781388',
          value: '0x0',
          gas: '0x6270',
          nonce: '0x0',
          type: '0x2',
          maxFeePerGas: '0x2',
          maxPriorityFeePerGas: '0x1',
          blockNumber: '0x100',
          blockHash: `0x${'cd'.repeat(32)}`,
          transactionIndex: '0x0',
          chainId: '0x1',
          v: '0x0',
          r: '0x1',
          s: '0x1',
        }
      case 'eth_sendTransaction':
        return TX_HASH
      case 'eth_getTransactionReceipt':
        return {
          blockHash: `0x${'cd'.repeat(32)}`,
          blockNumber: '0x100',
          contractAddress: null,
          cumulativeGasUsed: '0x5208',
          effectiveGasPrice: '0x1',
          from: ACCOUNT,
          gasUsed: '0x5208',
          logs: [],
          logsBloom: `0x${'00'.repeat(256)}`,
          status: state.txStatus === 'reverted' ? '0x0' : '0x1',
          to: GovernorContract.address,
          transactionHash: TX_HASH,
          transactionIndex: '0x0',
          type: '0x2',
        }
      // No ENS names or gas estimates in tests
      default:
        throw new Error(`Unhandled RPC method ${method}`)
    }
  }

  return { request, requests }
}

export function createTestWallet(chain: ReturnType<typeof createTestChain>) {
  const wallet = new MockWallet({
    account: ACCOUNT,
    chainId: 1,
    rpcUrl: 'unused',
  })
  wallet.delayMs = 0
  // Send the wallet's own RPC calls to the test chain
  ;(wallet as unknown as { rpc: unknown }).rpc = (
    method: string,
    params?: unknown
  ) => chain.request({ method, params })
  return wallet
}

export function createTestConfig(
  wallet: MockWallet,
  chain: ReturnType<typeof createTestChain>
) {
  return createConfig({
    chains: [mainnet],
    multiInjectedProviderDiscovery: false,
    connectors: [
      injected({
        target: () => ({
          id: 'dev.mock.wallet',
          name: 'Mock Wallet',
          provider: wallet as never,
        }),
      }),
    ],
    transports: { [mainnet.id]: custom(chain, { retryCount: 0 }) },
  })
}

/** Renders the whole app at a path, with a scripted wallet and chain */
export function renderApp(
  path: string,
  {
    chainState = { hasVoted: false, votes: 0n },
  }: { chainState?: ChainState } = {}
) {
  const queryClient = createQueryClient()
  // Fail fast in tests
  queryClient.setDefaultOptions({
    queries: {
      ...queryClient.getDefaultOptions().queries,
      retryDelay: 0,
    },
  })

  const chain = createTestChain(chainState)
  const wallet = createTestWallet(chain)
  const config = createTestConfig(wallet, chain)
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: [path] })
  )

  const result = render(
    <WagmiProvider
      // The app registers its own config type with wagmi
      config={config as never}
      reconnectOnMount={false}
    >
      <QueryClientProvider client={queryClient}>
        <WalletModalProvider>
          <RouterProvider router={router} />
        </WalletModalProvider>
      </QueryClientProvider>
    </WagmiProvider>
  )

  return { ...result, queryClient, router, wallet, chain, chainState, config }
}
