import { Button, type ButtonProps } from '@/components/ui/button'

// Shared with the server (server/content.tsx), which can't use wagmi

export function ConnectWalletButton(props: ButtonProps) {
  return (
    <Button className="rounded-full px-4" {...props}>
      Connect Wallet
    </Button>
  )
}

export function ConnectToVoteButton(props: ButtonProps) {
  return (
    <Button variant="primary" className="font-bold" {...props}>
      Connect to Vote
    </Button>
  )
}
