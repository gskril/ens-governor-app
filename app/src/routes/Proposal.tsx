import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from '@tanstack/react-router'
import type {
  EnhancedProposalSummary,
  EnhancedProposalWithVotes,
} from 'indexer/types'
import { useEffect } from 'react'
import { useEnsName } from 'wagmi'
import { mainnet } from 'wagmi/chains'

import { ConnectButton } from '@/components/ConnectButton'
import { Footer } from '@/components/Footer'
import { ProposalActionButton } from '@/components/ProposalActionButton'
import { ProposalCalldata } from '@/components/ProposalCalldata'
import {
  BACK_LINK_CLASS,
  BackLinkContent,
  ProposalLayout,
  ProposalNav,
} from '@/components/ProposalLayout'
import { ProposalMarkdown } from '@/components/ProposalMarkdown'
import { ProposalVote } from '@/components/ProposalVote'
import { VoteButton } from '@/components/VoteButton'
import {
  ErrorState,
  NotFound,
  RefreshError,
  Skeleton,
} from '@/components/states'
import { Card } from '@/components/ui/card'
import { TabsContent } from '@/components/ui/tabs'
import { isIndexerError, isValidProposalId } from '@/lib/api'
import { getCachedSummary, proposalQuery } from '@/lib/queries'

export function ProposalPage() {
  const { id } = useParams({ from: '/proposal/$id' })
  const queryClient = useQueryClient()
  const query = useQuery({
    ...proposalQuery(id),
    enabled: isValidProposalId(id),
  })

  // The proposal list has enough to show the top of the page while the rest
  // of the proposal loads
  const summary = query.data ?? getCachedSummary(queryClient, id)

  useEffect(() => {
    document.title = summary
      ? `ENS DAO | ${summary.title}`
      : 'ENS DAO Proposals'
  }, [summary?.title])

  if (!isValidProposalId(id) || isIndexerError(query.error, 'not-found')) {
    return (
      <PageShell>
        <NotFound title="This proposal could not be found." />
      </PageShell>
    )
  }

  if (!summary && query.isError) {
    return (
      <PageShell>
        <ErrorState
          error={query.error}
          onRetry={() => query.refetch()}
          isRetrying={query.isFetching}
          className="min-h-[50svh] justify-center"
        />
        <Footer />
      </PageShell>
    )
  }

  if (!summary) {
    return (
      <PageShell>
        <ProposalSkeleton />
      </PageShell>
    )
  }

  return (
    <PageShell>
      {query.isRefetchError && (
        <RefreshError
          onRetry={() => query.refetch()}
          isRetrying={query.isFetching}
        />
      )}

      <ProposalContent
        summary={summary}
        proposal={query.data}
        error={query.isError ? query.error : null}
        onRetry={() => query.refetch()}
        isRetrying={query.isFetching}
      />
    </PageShell>
  )
}

function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="container">
      <ProposalNav
        backLink={
          <Link to="/" className={BACK_LINK_CLASS}>
            <BackLinkContent />
          </Link>
        }
        connectButton={<ConnectButton />}
      />

      {children}
    </div>
  )
}

type ContentProps = {
  summary: EnhancedProposalSummary
  /** Undefined while the full proposal is loading */
  proposal?: EnhancedProposalWithVotes
  error: unknown
  onRetry: () => void
  isRetrying: boolean
}

function ProposalContent({
  summary,
  proposal,
  error,
  onRetry,
  isRetrying,
}: ContentProps) {
  const { data: proposerEnsName } = useEnsName({
    address: summary.proposer,
    chainId: mainnet.id,
  })

  return (
    <ProposalLayout
      summary={summary}
      proposerName={proposerEnsName}
      actions={
        <>
          {summary.status === 'active' && <VoteButton proposal={summary} />}

          {/* Queueing and executing need the calldata */}
          {summary.status === 'succeeded' && proposal && (
            <ProposalActionButton proposal={proposal} action="queue" />
          )}

          {summary.status === 'queued' && proposal && (
            <ProposalActionButton proposal={proposal} action="execute" />
          )}
        </>
      }
      description={
        proposal ? (
          <>
            <TabsContent value="body">
              <ProposalMarkdown>{proposal.description}</ProposalMarkdown>
            </TabsContent>

            <TabsContent value="calldata">
              <ProposalCalldata proposal={proposal} />
            </TabsContent>
          </>
        ) : (
          <DetailPlaceholder
            error={error}
            onRetry={onRetry}
            isRetrying={isRetrying}
          />
        )
      }
      votes={
        proposal
          ? proposal.votes.map((vote) => (
              <ProposalVote key={vote.id} vote={vote} />
            ))
          : !error && <VoteSkeletons />
      }
    />
  )
}

/** The description and calldata while they load, or why they didn't */
function DetailPlaceholder({
  error,
  onRetry,
  isRetrying,
}: Omit<ContentProps, 'summary' | 'proposal'>) {
  if (error) {
    return (
      <ErrorState error={error} onRetry={onRetry} isRetrying={isRetrying} />
    )
  }

  return (
    <div className="space-y-3 py-2" aria-busy>
      <Skeleton className="mb-6 h-8 w-2/3" />
      {Array.from({ length: 6 }, (_, index) => (
        <Skeleton
          key={index}
          className={index % 3 === 2 ? 'h-4 w-4/5' : 'h-4 w-full'}
        />
      ))}
    </div>
  )
}

function VoteSkeletons() {
  return Array.from({ length: 6 }, (_, index) => (
    <div key={index} className="flex items-center justify-between gap-4">
      <div className="flex items-center gap-1.5">
        <Skeleton className="size-6 rounded-full" />
        <Skeleton className="h-4 w-36" />
      </div>
      <Skeleton className="h-4 w-10" />
    </div>
  ))
}

/** Before anything about the proposal is known */
function ProposalSkeleton() {
  return (
    <div aria-busy className="space-y-6">
      <div className="flex flex-col gap-4 py-4">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-5 w-64" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card className="h-fit rounded-xl p-6 shadow-custom-card">
          <div className="space-y-3">
            <Skeleton className="mb-6 h-10 w-full" />
            {Array.from({ length: 8 }, (_, index) => (
              <Skeleton key={index} className="h-4 w-full" />
            ))}
          </div>
        </Card>

        <Card className="space-y-4 rounded-xl p-6 shadow-custom-card">
          <Skeleton className="mb-6 h-6 w-20" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </Card>
      </div>
    </div>
  )
}
