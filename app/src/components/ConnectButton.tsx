import { AlertTriangle } from 'lucide-react'
import { useConnection, useDisconnect } from 'wagmi'

import { ConnectWalletButton } from '@/components/ConnectButtons'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  useIsWrongChain,
  useWalletModal,
} from '@/components/wallet/WalletModal'
import { usePrimaryName } from '@/lib/ens'
import { cn, nameWithFallback } from '@/lib/utils'

export function ConnectButton() {
  const { openWalletModal } = useWalletModal()
  const { mutate: disconnect } = useDisconnect()

  const { address, status } = useConnection()
  const isWrongChain = useIsWrongChain()
  const { name: ensName, avatar } = usePrimaryName(address)

  // Restoring the last session on page load
  if (status === 'reconnecting') {
    return <ConnectWalletButton isLoading />
  }

  if (address && isWrongChain) {
    return (
      <Button
        variant="destructive"
        className="rounded-full px-4"
        onClick={openWalletModal}
      >
        <AlertTriangle />
        Wrong Network
      </Button>
    )
  }

  if (address) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          className={cn(
            buttonVariants({}),
            'h-fit gap-1.5 rounded-full bg-primary pb-1 pl-1 pr-4 pt-1 text-primary-foreground hover:bg-primary/90'
          )}
        >
          <img
            src={avatar ?? '/img/fallback-avatar.svg'}
            alt={nameWithFallback(ensName, address)}
            className="size-8 rounded-full object-cover"
          />
          {nameWithFallback(ensName, address)}
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onClick={() => disconnect()}>
            Disconnect
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }

  return <ConnectWalletButton onClick={openWalletModal} />
}
