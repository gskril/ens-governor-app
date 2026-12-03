import { UserRejectedRequestError } from 'viem'
import { describe, expect, test } from 'vitest'

import { isUserRejection, walletErrorMessage } from './walletErrors'

describe('walletErrorMessage', () => {
  test('rejections, however deeply wrapped', () => {
    const error = {
      name: 'ContractFunctionExecutionError',
      shortMessage: 'User rejected the request.',
      cause: new UserRejectedRequestError(new Error('denied')),
    }
    expect(isUserRejection(error)).toBe(true)
    expect(walletErrorMessage(error)).toBe(
      'The request was rejected in your wallet.'
    )
    expect(isUserRejection({ code: 4001 })).toBe(true)
  })

  test('a request already waiting in the wallet', () => {
    expect(walletErrorMessage({ code: -32002 })).toMatch(
      /already has a request/
    )
  })

  test('the wrong network', () => {
    expect(walletErrorMessage({ name: 'ConnectorChainMismatchError' })).toMatch(
      /wrong network/
    )
  })

  test('networks the wallet cannot switch to', () => {
    expect(walletErrorMessage({ code: 4902 })).toMatch(/couldn't switch/)
  })

  test('connection problems', () => {
    expect(
      walletErrorMessage({ name: 'X', cause: { name: 'HttpRequestError' } })
    ).toMatch(/Couldn't reach the network/)
  })

  test("falls back to viem's short message, then a generic one", () => {
    expect(
      walletErrorMessage({ cause: { shortMessage: 'Execution reverted.' } })
    ).toBe('Execution reverted.')
    expect(walletErrorMessage(new Error('???'))).toBe(
      'Something went wrong. Please try again.'
    )
  })
})
