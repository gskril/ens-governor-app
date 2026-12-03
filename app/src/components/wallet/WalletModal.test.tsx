import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GovernorContract } from 'indexer/contracts'
import { describe, expect, test } from 'vitest'

import {
  ACCOUNT,
  type ChainState,
  makeProposal,
  mockIndexer,
  renderApp,
} from '@/test/utils'

/** An active proposal, which gets the vote button */
function renderActiveProposal(chainState?: ChainState) {
  mockIndexer({
    '/proposals/1': () => Response.json(makeProposal({ status: 'active' })),
  })
  return renderApp('/proposal/1', { chainState })
}

async function openModal() {
  await userEvent.click(
    await screen.findByRole('button', { name: 'Connect Wallet' })
  )
  return screen.findByRole('dialog')
}

async function connect() {
  const dialog = await openModal()
  await userEvent.click(
    within(dialog).getByRole('button', { name: /Mock Wallet/ })
  )
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  )
}

const SHORT_ACCOUNT = /0x0000\.\.\.00aa/i

describe('connecting', () => {
  test('lists wallets and connects, then closes', async () => {
    renderActiveProposal()
    const dialog = await openModal()

    expect(within(dialog).getByText('Connect a Wallet')).toBeInTheDocument()
    await userEvent.click(
      within(dialog).getByRole('button', { name: /Mock Wallet/ })
    )

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    expect(await screen.findByText(SHORT_ACCOUNT)).toBeInTheDocument()
  })

  test('shows a pending state while the wallet asks', async () => {
    const { wallet } = renderActiveProposal()
    wallet.delayMs = 200
    const dialog = await openModal()

    await userEvent.click(
      within(dialog).getByRole('button', { name: /Mock Wallet/ })
    )
    expect(within(dialog).getByText('Confirm in wallet')).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
  })

  test('explains a rejection and lets you try again', async () => {
    const { wallet } = renderActiveProposal()
    wallet.rejectNext('connect')
    const dialog = await openModal()
    const option = within(dialog).getByRole('button', { name: /Mock Wallet/ })

    await userEvent.click(option)
    expect(
      await within(dialog).findByText(
        'The request was rejected in your wallet.'
      )
    ).toBeInTheDocument()

    await userEvent.click(option)
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    expect(await screen.findByText(SHORT_ACCOUNT)).toBeInTheDocument()
  })

  test('disconnects from the account menu', async () => {
    renderActiveProposal()
    await connect()

    await userEvent.click(await screen.findByText(SHORT_ACCOUNT))
    await userEvent.click(
      await screen.findByRole('menuitem', { name: 'Disconnect' })
    )

    expect(
      await screen.findByRole('button', { name: 'Connect Wallet' })
    ).toBeInTheDocument()
  })

  test('follows the wallet when it disconnects on its own', async () => {
    const { wallet } = renderActiveProposal()
    await connect()

    act(() => wallet.disconnectFromWallet())
    expect(
      await screen.findByRole('button', { name: 'Connect Wallet' })
    ).toBeInTheDocument()
  })
})

describe('networks', () => {
  test('flags the wrong network and switches back', async () => {
    const { wallet } = renderActiveProposal()
    await connect()

    act(() => wallet.setChain(10))
    await userEvent.click(
      await screen.findByRole('button', { name: /Wrong Network/ })
    )

    const dialog = await screen.findByRole('dialog')
    wallet.rejectNext('switch')
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Switch to Ethereum' })
    )
    expect(
      await within(dialog).findByText(
        'The request was rejected in your wallet.'
      )
    ).toBeInTheDocument()

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Switch to Ethereum' })
    )
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    expect(wallet.chainId).toBe(1)
    expect(await screen.findByText(SHORT_ACCOUNT)).toBeInTheDocument()
  })

  test('connecting a wallet on another network leads to the switcher', async () => {
    const { wallet } = renderActiveProposal()
    wallet.chainId = 8453
    const dialog = await openModal()

    await userEvent.click(
      within(dialog).getByRole('button', { name: /Mock Wallet/ })
    )
    expect(await within(dialog).findByText('Wrong Network')).toBeInTheDocument()
  })

  test('the switcher can disconnect instead', async () => {
    const { wallet } = renderActiveProposal()
    await connect()
    act(() => wallet.setChain(10))

    await userEvent.click(
      await screen.findByRole('button', { name: /Wrong Network/ })
    )
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Disconnect',
      })
    )
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    )
    expect(
      await screen.findByRole('button', { name: 'Connect Wallet' })
    ).toBeInTheDocument()
  })
})

describe('voting', () => {
  test('asks to connect first', async () => {
    renderActiveProposal()
    await userEvent.click(
      await screen.findByRole('button', { name: 'Connect to Vote' })
    )
    expect(await screen.findByText('Connect a Wallet')).toBeInTheDocument()
  })

  test('shows voting power once connected', async () => {
    renderActiveProposal({ hasVoted: false, votes: 1500n * 10n ** 18n })
    await connect()
    expect(
      await screen.findByRole('button', { name: 'Vote with 1.5K $ENS' })
    ).toBeInTheDocument()
  })

  test('knows when you already voted', async () => {
    renderActiveProposal({ hasVoted: true, votes: 10n ** 18n })
    await connect()
    expect(
      await screen.findByRole('button', { name: 'Already Voted' })
    ).toBeDisabled()
  })

  test('asks to switch networks before voting', async () => {
    const { wallet } = renderActiveProposal({
      hasVoted: false,
      votes: 10n ** 18n,
    })
    await connect()
    act(() => wallet.setChain(10))
    expect(
      await screen.findByRole('button', { name: 'Switch to Ethereum to Vote' })
    ).toBeInTheDocument()
  })

  test('offers a retry when voting power cannot be read', async () => {
    const { chainState } = renderActiveProposal({
      hasVoted: false,
      votes: 10n ** 18n,
      failReads: true,
    })
    await connect()

    const retry = await screen.findByRole(
      'button',
      { name: 'Retry' },
      { timeout: 10_000 }
    )
    expect(
      screen.getByText("Couldn't load your voting power.")
    ).toBeInTheDocument()

    chainState.failReads = false
    await userEvent.click(retry)
    expect(
      await screen.findByRole('button', { name: 'Vote with 1 $ENS' })
    ).toBeInTheDocument()
  }, 15_000)

  test('a rejected vote can be sent again, and goes through', async () => {
    const { wallet, chain } = renderActiveProposal({
      hasVoted: false,
      votes: 10n ** 18n,
    })
    await connect()

    await userEvent.click(
      await screen.findByRole('button', { name: 'Vote with 1 $ENS' })
    )
    const dialog = await screen.findByRole('dialog')
    const submit = within(dialog).getByRole('button', {
      name: 'Vote with 1 $ENS',
    })

    wallet.rejectNext('transaction')
    await userEvent.click(submit)
    expect(
      await within(dialog).findByText(
        'The request was rejected in your wallet.'
      )
    ).toBeInTheDocument()

    await userEvent.click(submit)
    expect(
      await within(dialog).findByRole('button', { name: 'Success!' })
    ).toBeInTheDocument()
    expect(within(dialog).getByText('View on Etherscan')).toBeInTheDocument()

    const sent = chain.requests.filter(
      (r) => r.method === 'eth_sendTransaction'
    )
    expect(sent).toHaveLength(1)
    const [tx] = sent[0]!.params as [{ from: string; to: string; gas: string }]
    expect(tx.from.toLowerCase()).toBe(ACCOUNT)
    expect(tx.to.toLowerCase()).toBe(GovernorContract.address.toLowerCase())
    // Our gas estimate plus 20%
    expect(BigInt(tx.gas)).toBe((21000n * 120n) / 100n)
  })

  test('says when a vote fails onchain', async () => {
    renderActiveProposal({
      hasVoted: false,
      votes: 10n ** 18n,
      txStatus: 'reverted',
    })
    await connect()

    await userEvent.click(
      await screen.findByRole('button', { name: 'Vote with 1 $ENS' })
    )
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Vote with 1 $ENS' })
    )
    expect(
      await within(dialog).findByText(/^The transaction failed onchain/)
    ).toBeInTheDocument()
  })
})
