import { onlineManager } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test } from 'vitest'

import { makeSummary, mockIndexer, offline, renderApp } from '@/test/utils'

describe('home page', () => {
  test('shows skeleton rows, then the proposals', async () => {
    let respond!: () => void
    mockIndexer({
      '/proposals': () =>
        new Promise((resolve) => {
          respond = () =>
            resolve(
              Response.json([
                makeSummary({ id: '1', title: 'First', status: 'active' }),
                makeSummary({ id: '2', title: 'Second', status: 'defeated' }),
              ])
            )
        }),
    })

    renderApp('/')
    expect(await screen.findAllByTestId('skeleton-row')).toHaveLength(8)

    act(() => respond())

    const link = await screen.findByRole('link', { name: 'First' })
    expect(link).toHaveAttribute('href', '/proposal/1')
    expect(screen.getByRole('link', { name: 'Second' })).toBeInTheDocument()
    expect(screen.queryByTestId('skeleton-row')).not.toBeInTheDocument()
    expect(screen.getAllByText('ACTIVE')[0]).toBeInTheDocument()
    // 2M for, 0.5M against
    expect(screen.getAllByText('2.5M')[0]).toBeInTheDocument()
    expect(screen.getAllByText('80%')[0]).toBeInTheDocument()
  })

  test('says so when there are no proposals', async () => {
    mockIndexer({ '/proposals': () => Response.json([]) })
    renderApp('/')
    expect(await screen.findByText('No proposals yet.')).toBeInTheDocument()
  })

  test('recovers from a connection failure with the retry button', async () => {
    let up = false
    mockIndexer({
      '/proposals': (url) =>
        up
          ? Response.json([makeSummary({ title: 'Back online' })])
          : offline(url),
    })

    renderApp('/')
    const alert = await screen.findByRole('alert')
    expect(
      within(alert).getByText("Can't reach the server")
    ).toBeInTheDocument()

    up = true
    await userEvent.click(
      within(alert).getByRole('button', { name: /try again/i })
    )
    expect(await screen.findByText('Back online')).toBeInTheDocument()
  })

  test('explains a syncing indexer instead of offering a retry', async () => {
    mockIndexer({
      '/proposals': () => Response.json({ error: 'syncing' }, { status: 503 }),
    })
    renderApp('/')
    const alert = await screen.findByRole('alert')
    expect(
      within(alert).getByText('Catching up to the latest blocks')
    ).toBeInTheDocument()
    expect(within(alert).queryByRole('button')).not.toBeInTheDocument()
  })

  test('keeps showing loaded proposals when a refresh fails', async () => {
    let up = true
    mockIndexer({
      '/proposals': (url) =>
        up ? Response.json([makeSummary({ title: 'Cached' })]) : offline(url),
    })

    const { queryClient } = renderApp('/')
    expect(await screen.findByText('Cached')).toBeInTheDocument()

    up = false
    await act(() =>
      queryClient.refetchQueries({ queryKey: ['proposals'] }).catch(() => {})
    )

    expect(
      await screen.findByText("Couldn't refresh. This may be out of date.")
    ).toBeInTheDocument()
    expect(screen.getByText('Cached')).toBeInTheDocument()

    up = true
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() =>
      expect(
        screen.queryByText("Couldn't refresh. This may be out of date.")
      ).not.toBeInTheDocument()
    )
  })

  test('shows a banner while offline', async () => {
    mockIndexer({ '/proposals': () => Response.json([makeSummary()]) })
    renderApp('/')
    await screen.findByText('Fund the thing')

    act(() => onlineManager.setOnline(false))
    expect(await screen.findByText(/You're offline/)).toBeInTheDocument()

    act(() => onlineManager.setOnline(true))
    await waitFor(() =>
      expect(screen.queryByText(/You're offline/)).not.toBeInTheDocument()
    )
  })

  test('unknown pages render a 404', async () => {
    mockIndexer({})
    renderApp('/nope')
    expect(
      await screen.findByText('This page could not be found.')
    ).toBeInTheDocument()
  })
})
