import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test } from 'vitest'

import {
  makeProposal,
  makeSummary,
  mockIndexer,
  offline,
  renderApp,
} from '@/test/utils'

describe('proposal page', () => {
  test('renders the proposal, its description and votes', async () => {
    mockIndexer({ '/proposals/1': () => Response.json(makeProposal()) })
    renderApp('/proposal/1')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Fund the thing' })
    ).toBeInTheDocument()
    expect(
      await screen.findByText('The body of the proposal.')
    ).toBeInTheDocument()
    expect(screen.getByText('Looks good')).toBeInTheDocument()
    expect(screen.getByText('voted for')).toBeInTheDocument()
    await waitFor(() => expect(document.title).toBe('ENS DAO | Fund the thing'))
  })

  test('shows what the proposal list knows while the rest loads', async () => {
    let respond!: () => void
    mockIndexer({
      '/proposals': () =>
        Response.json([makeSummary({ id: '1', title: 'From the list' })]),
      '/proposals/1': () =>
        new Promise((resolve) => {
          respond = () =>
            resolve(Response.json(makeProposal({ title: 'From the list' })))
        }),
    })

    const { router } = renderApp('/')
    await userEvent.click(
      await screen.findByRole('link', { name: 'From the list' })
    )

    // Title and vote totals right away, from the list
    expect(
      await screen.findByRole('heading', { level: 1, name: 'From the list' })
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/proposal/1')
    expect(
      screen.queryByText('The body of the proposal.')
    ).not.toBeInTheDocument()

    act(() => respond())
    expect(
      await screen.findByText('The body of the proposal.')
    ).toBeInTheDocument()
  })

  test('shows a skeleton when nothing is known yet', async () => {
    mockIndexer({ '/proposals/1': () => new Promise(() => {}) })
    const { container } = renderApp('/proposal/1')
    await waitFor(() =>
      expect(container.querySelector('[aria-busy]')).toBeInTheDocument()
    )
    expect(
      screen.getByRole('link', { name: /All Proposals/ })
    ).toBeInTheDocument()
  })

  test('404s for a proposal that does not exist', async () => {
    mockIndexer({})
    renderApp('/proposal/999')
    expect(
      await screen.findByText('This proposal could not be found.')
    ).toBeInTheDocument()
  })

  test('404s for an id that is not a number, without a request', async () => {
    const fetch = mockIndexer({})
    renderApp('/proposal/hello')
    expect(
      await screen.findByText('This proposal could not be found.')
    ).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })

  test('can retry after a connection failure', async () => {
    let up = false
    mockIndexer({
      '/proposals/1': (url) =>
        up ? Response.json(makeProposal()) : offline(url),
    })

    renderApp('/proposal/1')
    const alert = await screen.findByRole('alert')
    expect(
      within(alert).getByText("Can't reach the server")
    ).toBeInTheDocument()

    up = true
    await userEvent.click(
      within(alert).getByRole('button', { name: /try again/i })
    )
    expect(
      await screen.findByText('The body of the proposal.')
    ).toBeInTheDocument()
  })

  test('explains a failure to load the rest of a proposal from the list', async () => {
    mockIndexer({
      '/proposals': () => Response.json([makeSummary({ id: '1' })]),
      '/proposals/1': () => new Response('Bad gateway', { status: 502 }),
    })

    renderApp('/')
    await userEvent.click(
      await screen.findByRole('link', { name: 'Fund the thing' })
    )

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Fund the thing' })
    ).toBeInTheDocument()
    expect(await screen.findByText('Something went wrong')).toBeInTheDocument()
  })
})
