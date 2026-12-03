import { useQueryClient } from '@tanstack/react-query'
import { GovernorContract } from 'indexer/contracts'
import type { EnhancedProposalSummary } from 'indexer/types'
import { RefreshCw } from 'lucide-react'
import { useEffect } from 'react'
import {
  useAccount,
  useReadContracts,
  useWaitForTransactionReceipt,
} from 'wagmi'
import { mainnet } from 'wagmi/chains'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import {
  ErrorMessage,
  useIsWrongChain,
  useWalletModal,
} from '@/components/wallet/WalletModal'
import { useEstimatedWriteContract } from '@/hooks/useEstimatedWriteContract'
import { refreshProposalSoon } from '@/lib/queries'
import { bigintToFormattedString } from '@/lib/utils'
import { isUserRejection, receiptErrorMessage } from '@/lib/walletErrors'

type Props = {
  proposal: Pick<EnhancedProposalSummary, 'id' | 'startBlock'>
}

export function VoteButton({ proposal }: Props) {
  const queryClient = useQueryClient()
  const { address, status } = useAccount()
  const isWrongChain = useIsWrongChain()
  const { openWalletModal } = useWalletModal()
  const tx = useEstimatedWriteContract()
  const receipt = useWaitForTransactionReceipt({
    hash: tx.data,
    chainId: mainnet.id,
  })

  const multicall = useReadContracts({
    contracts: [
      {
        ...GovernorContract,
        functionName: 'hasVoted',
        args: [BigInt(proposal.id), address!],
        chainId: mainnet.id,
      },
      {
        ...GovernorContract,
        functionName: 'getVotes',
        args: [address!, BigInt(proposal.startBlock)],
        chainId: mainnet.id,
      },
    ],
    // Surface a failed read as an error instead of a missing result
    allowFailure: false,
    query: {
      enabled: !!address,
    },
  })

  const [hasVoted, votingPower] = multicall.data ?? []
  const isConfirmed = receipt.data?.status === 'success'
  const isReverted = receipt.data?.status === 'reverted'

  useEffect(() => {
    if (isConfirmed) {
      void multicall.refetch()
      refreshProposalSoon(queryClient, proposal.id)
    }
  }, [isConfirmed])

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const formData = new FormData(e.target as HTMLFormElement)
    const choice = Number(formData.get('choice') as string)
    const reason = formData.get('reason') as string

    if (reason) {
      tx.writeContract({
        ...GovernorContract,
        functionName: 'castVoteWithReason',
        args: [BigInt(proposal.id), choice, reason],
      })
    } else {
      tx.writeContract({
        ...GovernorContract,
        functionName: 'castVote',
        args: [BigInt(proposal.id), choice],
      })
    }
  }

  if (status === 'reconnecting' || status === 'connecting') {
    return <Button variant="primary" disabled isLoading />
  }

  if (!address) {
    return (
      <Button variant="primary" className="font-bold" onClick={openWalletModal}>
        Connect to Vote
      </Button>
    )
  }

  if (isWrongChain) {
    return (
      <Button variant="primary" className="font-bold" onClick={openWalletModal}>
        Switch to Ethereum to Vote
      </Button>
    )
  }

  if (multicall.isError && !multicall.data) {
    return (
      <div className="flex flex-col items-end gap-1.5">
        <Button
          variant="primary"
          className="font-bold"
          onClick={() => multicall.refetch()}
          isLoading={multicall.isFetching}
        >
          {!multicall.isFetching && <RefreshCw />}
          Retry
        </Button>
        <p className="text-sm text-muted-foreground">
          Couldn&apos;t load your voting power.
        </p>
      </div>
    )
  }

  if (!multicall.data) {
    return <Button variant="primary" disabled isLoading />
  }

  return (
    <Dialog
      onOpenChange={(open) => {
        // Start over when reopened after a failed or rejected attempt
        if (open && !tx.data) tx.reset()
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="primary"
          className="font-bold"
          disabled={hasVoted === true}
        >
          {hasVoted === true
            ? 'Already Voted'
            : `Vote with ${bigintToFormattedString(votingPower ?? 0n)} $ENS`}
        </Button>
      </DialogTrigger>

      <DialogContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="text-2xl font-semibold">
              Vote Onchain
            </DialogTitle>
            <DialogDescription className="text-base">
              Once submitted, your vote cannot be changed.
            </DialogDescription>
          </DialogHeader>

          {/* Select choice */}
          <div className="space-y-4">
            <RadioGroup defaultValue="1" name="choice" disabled={!!tx.data}>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="1" id="1" />
                <Label htmlFor="1">For</Label>
              </div>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="0" id="0" />
                <Label htmlFor="0">Against</Label>
              </div>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="2" id="2" />
                <Label htmlFor="2">Abstain</Label>
              </div>
            </RadioGroup>

            <div className="space-y-0.5">
              <Label htmlFor="reason">Reason</Label>
              <Textarea
                id="reason"
                name="reason"
                placeholder="I believe..."
                disabled={!!tx.data}
              />
            </div>
          </div>

          <DialogFooter className="!flex-col items-end gap-1.5">
            <div className="flex items-center gap-2">
              <DialogClose asChild>
                <Button variant="outline">Close</Button>
              </DialogClose>

              {isConfirmed ? (
                <DialogClose asChild>
                  <Button className="bg-green-600 font-bold hover:bg-green-600/90">
                    Success!
                  </Button>
                </DialogClose>
              ) : (
                <Button
                  type="submit"
                  variant="primary"
                  className="font-bold"
                  isLoading={tx.isPending || receipt.isLoading}
                  disabled={isReverted}
                >
                  Vote with {bigintToFormattedString(votingPower ?? 0n)} $ENS
                </Button>
              )}
            </div>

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

            {tx.data && (
              <a
                href={`https://etherscan.io/tx/${tx.data}`}
                target="_blank"
                className="flex items-center gap-1 text-sm text-muted-foreground hover:underline"
              >
                View on Etherscan
              </a>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
