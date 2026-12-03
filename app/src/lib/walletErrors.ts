type ErrorLike = {
  name?: string
  code?: number
  shortMessage?: string
  message?: string
  cause?: unknown
}

/** Walks an error and its causes, since viem and wagmi wrap errors in layers */
function* chain(error: unknown): Generator<ErrorLike> {
  let current: unknown = error
  for (let depth = 0; current && depth < 10; depth++) {
    if (typeof current !== 'object') return
    yield current as ErrorLike
    current = (current as ErrorLike).cause
  }
}

function has(error: unknown, test: (error: ErrorLike) => boolean) {
  for (const item of chain(error)) {
    if (test(item)) return true
  }
  return false
}

export function isUserRejection(error: unknown) {
  return has(
    error,
    (e) =>
      e.code === 4001 ||
      e.name === 'UserRejectedRequestError' ||
      /user (rejected|denied|cancel)/i.test(e.message ?? '')
  )
}

/** Turns wallet and transaction errors into something a person can act on */
export function walletErrorMessage(error: unknown): string {
  if (!error) return ''

  if (isUserRejection(error)) {
    return 'The request was rejected in your wallet.'
  }

  if (has(error, (e) => e.code === -32002)) {
    return 'Your wallet already has a request waiting. Open it to continue.'
  }

  if (
    has(error, (e) =>
      ['ConnectorNotFoundError', 'ProviderNotFoundError'].includes(e.name ?? '')
    )
  ) {
    return "Couldn't find that wallet. Make sure it's installed and unlocked."
  }

  if (
    has(error, (e) =>
      ['ChainMismatchError', 'ConnectorChainMismatchError'].includes(
        e.name ?? ''
      )
    )
  ) {
    return 'Your wallet is on the wrong network. Switch to Ethereum and try again.'
  }

  if (
    has(
      error,
      (e) =>
        e.code === 4902 ||
        e.name === 'SwitchChainNotSupportedError' ||
        e.name === 'SwitchChainError'
    )
  ) {
    return "Your wallet couldn't switch networks. Switch to Ethereum in your wallet instead."
  }

  if (has(error, (e) => e.name === 'ConnectorAlreadyConnectedError')) {
    return 'That wallet is already connected.'
  }

  if (
    has(
      error,
      (e) => e.name === 'HttpRequestError' || e.name === 'TimeoutError'
    )
  ) {
    return "Couldn't reach the network. Check your connection and try again."
  }

  for (const item of chain(error)) {
    if (item.shortMessage) return item.shortMessage
  }

  return 'Something went wrong. Please try again.'
}

/**
 * Waiting on a transaction fails when it reverts (wagmi throws with the revert
 * reason) or when the receipt can't be fetched.
 */
export function receiptErrorMessage(error: unknown): string {
  if (has(error, (e) => e.name === 'WaitForTransactionReceiptTimeoutError')) {
    return 'The transaction is taking a while. Check Etherscan for its status.'
  }

  if (
    has(
      error,
      (e) => e.name === 'HttpRequestError' || e.name === 'TimeoutError'
    )
  ) {
    return "Couldn't check on the transaction. Check Etherscan for its status."
  }

  let reason: string | undefined
  for (const item of chain(error)) {
    reason = item.shortMessage ?? reason
  }
  reason ??= (error as ErrorLike).message
  if (reason && reason !== 'unknown reason' && reason.length < 200) {
    return `The transaction failed onchain: ${reason.replace(/\.$/, '')}.`
  }

  return 'The transaction failed onchain.'
}
