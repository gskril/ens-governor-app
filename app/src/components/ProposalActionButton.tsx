import { useQueryClient } from '@tanstack/react-query'
import { GovernorContract } from 'indexer/contracts'
import type { EnhancedProposal } from 'indexer/types'
import { useEffect } from 'react'
import {
  useConnection,
  useSimulateContract,
  useWaitForTransactionReceipt,
} from 'wagmi'
import { mainnet } from 'wagmi/chains'

import {
  ErrorMessage,
  useIsWrongChain,
  useWalletModal,
} from '@/components/wallet/WalletModal'
import { useEstimatedWriteContract } from '@/hooks/useEstimatedWriteContract'
import { refreshProposalSoon } from '@/lib/queries'
import { cn } from '@/lib/utils'
import { isUserRejection, receiptErrorMessage } from '@/lib/walletErrors'

import { Button, buttonVariants } from './ui/button'

interface Props {
  proposal: EnhancedProposal
  action: 'execute' | 'queue'
}

export function ProposalActionButton({ proposal, action }: Props) {
  const queryClient = useQueryClient()
  const { address } = useConnection()
  const isWrongChain = useIsWrongChain()
  const { openWalletModal } = useWalletModal()
  const tx = useEstimatedWriteContract()
  const receipt = useWaitForTransactionReceipt({
    hash: tx.data,
    chainId: mainnet.id,
  })

  const data = {
    ...GovernorContract,
    functionName: action,
    args: [
      proposal.targets, // targets
      proposal.values.map((value) => BigInt(value)), // values
      proposal.calldatas, // calldatas
      proposal.descriptionHash, // descriptionHash
    ],
  } as const

  // Only offer the action when it would go through, e.g. not before the
  // timelock delay has passed
  const simulate = useSimulateContract({
    ...data,
    account: address,
    chainId: mainnet.id,
    query: { enabled: !!address },
  })

  const isConfirmed = receipt.data?.status === 'success'
  const isReverted = receipt.data?.status === 'reverted'

  useEffect(() => {
    if (isConfirmed) refreshProposalSoon(queryClient, proposal.id)
  }, [isConfirmed])

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    tx.writeContract(data)
  }

  if (isConfirmed) {
    return (
      <a
        className={cn(
          buttonVariants(),
          'bg-green-600 font-bold hover:bg-green-600/90'
        )}
        href={`https://etherscan.io/tx/${tx.data}`}
        target="_blank"
      >
        Success!
      </a>
    )
  }

  if (!simulate.data) return null

  return (
    <form onSubmit={handleSubmit} className="flex flex-col items-end gap-1.5">
      {isWrongChain ? (
        <Button
          type="button"
          variant="primary"
          className="w-full font-bold"
          onClick={openWalletModal}
        >
          Switch to Ethereum to {action}
        </Button>
      ) : (
        <Button
          type="submit"
          variant="primary"
          className="w-full font-bold capitalize"
          isLoading={tx.isPending || receipt.isLoading}
        >
          {action}
        </Button>
      )}

      {tx.error && (
        <ErrorMessage
          error={tx.error}
          muted={isUserRejection(tx.error)}
          className="text-right"
        />
      )}

      {receipt.error && (
        <p role="alert" className="text-right text-sm text-destructive">
          {receiptErrorMessage(receipt.error)}
        </p>
      )}

      {isReverted && (
        <p role="alert" className="text-right text-sm text-destructive">
          The transaction failed onchain.
        </p>
      )}
    </form>
  )
}
