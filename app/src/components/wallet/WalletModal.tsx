import { Loader2, QrCode, Wallet } from 'lucide-react'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { useConnect, useConnection, useDisconnect, useSwitchChain } from 'wagmi'
import { mainnet } from 'wagmi/chains'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { isUserRejection, walletErrorMessage } from '@/lib/walletErrors'

import { type WalletOption, useWalletOptions } from './useWalletOptions'

type WalletModalContextValue = {
  /** Opens the wallet list, or the network switcher when on the wrong chain */
  openWalletModal: () => void
}

const WalletModalContext = createContext<WalletModalContextValue | null>(null)

export function useWalletModal() {
  const context = useContext(WalletModalContext)
  if (!context) {
    throw new Error('useWalletModal must be used within WalletModalProvider')
  }
  return context
}

/** Whether the connected wallet is on a chain the app doesn't support */
export function useIsWrongChain() {
  const { isConnected, chainId } = useConnection()
  return isConnected && chainId !== mainnet.id
}

export function WalletModalProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const openWalletModal = useCallback(() => setOpen(true), [])
  const value = useMemo(() => ({ openWalletModal }), [openWalletModal])

  return (
    <WalletModalContext.Provider value={value}>
      {children}
      <WalletModal open={open} onOpenChange={setOpen} />
    </WalletModalContext.Provider>
  )
}

function WalletModal({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { isConnected } = useConnection()
  const isWrongChain = useIsWrongChain()

  // Nothing left to do once the wallet is connected to the right chain
  useEffect(() => {
    if (open && isConnected && !isWrongChain) onOpenChange(false)
  }, [open, isConnected, isWrongChain, onOpenChange])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        {isWrongChain ? (
          <SwitchNetwork onClose={() => onOpenChange(false)} />
        ) : (
          <ConnectWallet onClose={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  )
}

function ConnectWallet({ onClose }: { onClose: () => void }) {
  const options = useWalletOptions()
  const connect = useConnect()

  // Errors from a previous attempt shouldn't greet the next visit
  useEffect(() => () => connect.reset(), [])

  const pendingId = connect.isPending
    ? connect.variables?.connector &&
      'id' in connect.variables.connector &&
      connect.variables.connector.id
    : undefined

  function handleConnect(option: WalletOption) {
    // WalletConnect shows its own QR code modal, which this dialog would sit
    // on top of and block
    if (option.kind === 'walletconnect') onClose()
    // No chainId: rejecting the network switch would fail the whole connection.
    // A wallet on the wrong network gets the switcher in this modal instead.
    connect.mutate({ connector: option.connector })
  }

  const hasBrowserWallet = options.some((option) => option.kind === 'browser')

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-xl font-semibold">
          Connect a Wallet
        </DialogTitle>
        <DialogDescription>
          Vote on and execute proposals with your $ENS.
        </DialogDescription>
      </DialogHeader>

      <ul className="flex flex-col gap-2">
        {options.map((option) => (
          <li key={option.connector.uid}>
            <WalletButton
              option={option}
              isPending={pendingId === option.connector.id}
              disabled={connect.isPending}
              onClick={() => handleConnect(option)}
            />
          </li>
        ))}
      </ul>

      {options.length === 0 && (
        <p className="py-4 text-center text-sm text-muted-foreground">
          No wallets are available.
        </p>
      )}

      {!hasBrowserWallet && (
        <p className="text-xs text-muted-foreground">
          No browser wallet detected. Install one, or connect a mobile wallet
          with WalletConnect.
        </p>
      )}

      {connect.error && (
        <ErrorMessage
          error={connect.error}
          // A rejection is the person's own choice, not something to fix
          muted={isUserRejection(connect.error)}
        />
      )}
    </>
  )
}

function WalletButton({
  option,
  isPending,
  disabled,
  onClick,
}: {
  option: WalletOption
  isPending: boolean
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg border p-3 text-left font-medium transition-colors',
        'hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        'disabled:cursor-not-allowed disabled:opacity-60',
        isPending && 'border-primary-brand disabled:opacity-100'
      )}
    >
      <WalletIcon option={option} />
      <span className="flex-1">{option.name}</span>
      {isPending && (
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Confirm in wallet
        </span>
      )}
    </button>
  )
}

function WalletIcon({ option }: { option: WalletOption }) {
  if (option.icon) {
    return (
      <img
        src={option.icon}
        alt=""
        className="size-8 shrink-0 rounded-md object-contain"
      />
    )
  }

  const Icon = option.kind === 'walletconnect' ? QrCode : Wallet

  return (
    <span
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-md text-white',
        option.kind === 'walletconnect' && 'bg-[#3b99fc]',
        option.kind === 'coinbase' && 'bg-[#0052ff]',
        option.kind === 'browser' && 'bg-zinc-700'
      )}
    >
      <Icon className="size-4" />
    </span>
  )
}

function SwitchNetwork({ onClose }: { onClose: () => void }) {
  const switchChain = useSwitchChain()
  const { mutate: disconnect } = useDisconnect()

  useEffect(() => () => switchChain.reset(), [])

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-xl font-semibold">
          Wrong Network
        </DialogTitle>
        <DialogDescription>
          ENS governance happens on Ethereum. Switch your wallet to Ethereum to
          continue.
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-2">
        <Button
          variant="primary"
          className="font-bold"
          isLoading={switchChain.isPending}
          onClick={() => switchChain.mutate({ chainId: mainnet.id })}
        >
          {switchChain.isPending ? 'Confirm in wallet' : 'Switch to Ethereum'}
        </Button>

        <Button
          variant="outline"
          onClick={() => {
            disconnect()
            onClose()
          }}
        >
          Disconnect
        </Button>
      </div>

      {switchChain.error && (
        <ErrorMessage
          error={switchChain.error}
          muted={isUserRejection(switchChain.error)}
        />
      )}
    </>
  )
}

export function ErrorMessage({
  error,
  muted = false,
  className,
}: {
  error: unknown
  muted?: boolean
  className?: string
}) {
  return (
    <p
      role="alert"
      className={cn(
        'text-sm',
        muted ? 'text-muted-foreground' : 'text-destructive',
        className
      )}
    >
      {walletErrorMessage(error)}
    </p>
  )
}
