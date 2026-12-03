import { onlineManager } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowLeft, CloudOff, Loader2, RefreshCw, WifiOff } from 'lucide-react'
import { useSyncExternalStore } from 'react'

import { Button } from '@/components/ui/button'
import { Typography } from '@/components/ui/typography'
import { type IndexerErrorKind, isIndexerError } from '@/lib/api'
import { cn } from '@/lib/utils'

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn('animate-pulse rounded-md bg-zinc-100', className)}
    />
  )
}

export function useIsOnline() {
  return useSyncExternalStore(
    (callback) => onlineManager.subscribe(callback),
    () => onlineManager.isOnline(),
    () => true
  )
}

const ERROR_COPY: Record<
  Exclude<IndexerErrorKind, 'not-found'>,
  { title: string; description: string }
> = {
  network: {
    title: "Can't reach the server",
    description: 'Check your connection. This page will retry on its own.',
  },
  syncing: {
    title: 'Catching up to the latest blocks',
    description:
      'The indexer is syncing with Ethereum. This page will update on its own in a moment.',
  },
  server: {
    title: 'Something went wrong',
    description: "The server couldn't load this data. Please try again.",
  },
}

/** Shown in place of data that couldn't be loaded at all */
export function ErrorState({
  error,
  onRetry,
  isRetrying,
  className,
}: {
  error: unknown
  onRetry: () => void
  isRetrying: boolean
  className?: string
}) {
  const isOnline = useIsOnline()
  const kind = !isOnline
    ? 'network'
    : isIndexerError(error) && error.kind !== 'not-found'
      ? error.kind
      : 'server'
  const copy = ERROR_COPY[kind]
  const Icon =
    kind === 'syncing' ? Loader2 : kind === 'network' ? WifiOff : CloudOff

  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center gap-3 px-6 py-16 text-center',
        className
      )}
    >
      <Icon
        className={cn(
          'size-8 text-zinc-400',
          kind === 'syncing' && 'animate-spin'
        )}
      />
      <div className="space-y-1">
        <Typography as="h3" className="text-lg">
          {copy.title}
        </Typography>
        <Typography className="max-w-sm text-sm text-zinc-500">
          {copy.description}
        </Typography>
      </div>
      {kind !== 'syncing' && (
        <Button
          variant="outline"
          size="sm"
          onClick={onRetry}
          isLoading={isRetrying}
          disabled={!isOnline}
        >
          {!isRetrying && <RefreshCw />}
          Try again
        </Button>
      )}
    </div>
  )
}

/** Shown above already loaded data when refreshing it failed */
export function RefreshError({
  onRetry,
  isRetrying,
}: {
  onRetry: () => void
  isRetrying: boolean
}) {
  return (
    <div
      role="status"
      className="flex items-center justify-end gap-2 text-sm text-zinc-500"
    >
      <span>Couldn&apos;t refresh. This may be out of date.</span>
      <Button
        variant="link"
        size="xs"
        className="px-0 text-zinc-500"
        onClick={onRetry}
        disabled={isRetrying}
      >
        {isRetrying ? 'Retrying...' : 'Retry'}
      </Button>
    </div>
  )
}

/** A pill along the bottom of the screen while the browser is offline */
export function OfflineBanner() {
  const isOnline = useIsOnline()
  if (isOnline) return null

  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-4 z-40 mx-auto flex w-fit items-center gap-2 rounded-full bg-zinc-900 px-4 py-2 text-sm font-medium text-white shadow-lg"
    >
      <WifiOff className="size-4" />
      You&apos;re offline. What you see may be out of date.
    </div>
  )
}

export function NotFound({ title = 'This page could not be found.' }) {
  return (
    <div className="flex min-h-[60svh] flex-col items-center justify-center gap-6 text-center">
      <div className="flex items-center gap-4">
        <span className="border-r pr-4 text-2xl font-medium">404</span>
        <span className="text-sm">{title}</span>
      </div>
      <Link
        to="/"
        className="flex items-center gap-2 font-semibold text-zinc-500 hover:text-primary-brand"
      >
        <ArrowLeft className="size-5" />
        All Proposals
      </Link>
    </div>
  )
}
