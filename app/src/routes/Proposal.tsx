import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from '@tanstack/react-router'
import type {
  EnhancedProposalSummary,
  EnhancedProposalWithVotes,
} from 'indexer/types'
import { ArrowDown, ArrowLeft } from 'lucide-react'
import { useEffect } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useEnsName } from 'wagmi'
import { mainnet } from 'wagmi/chains'

import { ConnectButton } from '@/components/ConnectButton'
import { Footer } from '@/components/Footer'
import { ProposalActionButton } from '@/components/ProposalActionButton'
import { ProposalCalldata } from '@/components/ProposalCalldata'
import { ProposalStatus } from '@/components/ProposalStatus'
import { ProposalVote } from '@/components/ProposalVote'
import { VoteBar } from '@/components/VoteBar'
import { VoteButton } from '@/components/VoteButton'
import {
  ErrorState,
  NotFound,
  RefreshError,
  Skeleton,
} from '@/components/states'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Typography } from '@/components/ui/typography'
import { isIndexerError, isValidProposalId } from '@/lib/api'
import { getCachedSummary, proposalQuery } from '@/lib/queries'
import { remarkGroupCodeOnlyParagraphs } from '@/lib/remarkGroupCodeOnlyParagraphs'
import {
  formatTimestamp,
  getQuorumProgress,
  nameWithFallback,
  parseVotes,
} from '@/lib/utils'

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
      <div className="flex items-center justify-between">
        <Link
          to="/"
          className="flex w-fit items-center gap-2 font-semibold text-zinc-500"
        >
          <ArrowLeft className="size-5" />
          <span className="hidden sm:block">All Proposals</span>
          <span className="block sm:hidden">Home</span>
        </Link>

        <ConnectButton />
      </div>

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
    <>
      <div className="grid items-center gap-6 py-4 lg:grid-cols-[2fr_1fr]">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <ProposalStatus proposal={summary} />
            <Typography className="text-sm text-zinc-500">
              {/* Show "ends" or "ended" depending on the time */}
              {Number(summary.endTimestamp) > Date.now() / 1000
                ? 'Ends'
                : 'Ended'}{' '}
              {formatTimestamp(summary.endTimestamp, { includeTime: true })}
            </Typography>
          </div>

          <Typography as="h1">{summary.title}</Typography>

          <div className="flex flex-col justify-between gap-4 sm:flex-row">
            <Typography className="flex items-center text-sm">
              <span className="hidden sm:block">Proposed by</span>
              <span className="block sm:hidden">By</span>
              <div className="mx-1.5 flex items-center gap-1">
                {proposerEnsName && (
                  <img
                    src={`https://ens-api.gregskril.com/avatar/${proposerEnsName}?width=48`}
                    alt={proposerEnsName}
                    className="size-6 rounded-full object-cover"
                  />
                )}
                <a
                  href={`https://etherscan.io/address/${summary.proposer}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold hover:underline"
                >
                  {nameWithFallback(proposerEnsName, summary.proposer)}
                </a>
              </div>
              <span className="hidden sm:block">
                on {formatTimestamp(summary.createdAtTimestamp)}
              </span>
            </Typography>
          </div>
        </div>

        {(() => {
          const buttonStatuses = ['active', 'succeeded', 'queued']
          const showButton = buttonStatuses.includes(summary.status)

          if (!showButton) return null

          return (
            <div className="lg:w-fit lg:justify-self-end">
              {summary.status === 'active' && <VoteButton proposal={summary} />}

              {/* Queueing and executing need the calldata */}
              {summary.status === 'succeeded' && proposal && (
                <ProposalActionButton proposal={proposal} action="queue" />
              )}

              {summary.status === 'queued' && proposal && (
                <ProposalActionButton proposal={proposal} action="execute" />
              )}
            </div>
          )
        })()}
      </div>

      {/* Mobile votes */}
      <Card className="lg:hidden">
        <VotingCardHeader proposal={summary} />
      </Card>

      <a
        href="#votes"
        className={buttonVariants({
          variant: 'default',
          size: 'lg',
          className: 'w-full lg:hidden',
        })}
      >
        <ArrowDown />
        Skip to Votes
      </a>

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        {/* Proposal */}
        <Card className="h-fit overflow-x-auto rounded-xl shadow-custom-card">
          <Tabs defaultValue="body" className="md:p-3">
            <TabsList className="h-auto w-full justify-start rounded-lg p-2">
              <TabsTrigger className="w-full" value="body">
                Description
              </TabsTrigger>
              <TabsTrigger className="w-full" value="calldata">
                <span className="hidden lg:block">Executable Code</span>
                <span className="block lg:hidden">Code</span>
              </TabsTrigger>
            </TabsList>

            <CardContent className="px-3 pb-4 pt-2">
              {!proposal && (
                <DetailPlaceholder
                  error={error}
                  onRetry={onRetry}
                  isRetrying={isRetrying}
                />
              )}

              {/* Proposal body */}
              {proposal && (
                <TabsContent value="body">
                  <ReactMarkdown
                    components={{
                      h1: ({ children }) => (
                        <Typography as="h1" className="mb-6 lg:text-4xl">
                          {children}
                        </Typography>
                      ),
                      h2: ({ children }) => (
                        <Typography as="h2" className="mb-2">
                          {children}
                        </Typography>
                      ),
                      h3: ({ children }) => (
                        <Typography as="h3">{children}</Typography>
                      ),
                      h4: ({ children }) => (
                        <Typography as="h4">{children}</Typography>
                      ),
                      h5: ({ children }) => (
                        <Typography as="h5">{children}</Typography>
                      ),
                      h6: ({ children }) => (
                        <Typography as="h6">{children}</Typography>
                      ),
                      p: ({ children }) => (
                        <Typography as="p" className="break-words">
                          {children}
                        </Typography>
                      ),
                      a: ({ children, href }) => (
                        <a
                          href={href}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary-brand underline"
                        >
                          {children}
                        </a>
                      ),
                      ul: ({ children }) => (
                        <ul className="my-6 ml-6 list-disc [&>li]:mt-2">
                          {children}
                        </ul>
                      ),
                      ol: ({ children }) => (
                        <ol className="my-6 ml-6 list-decimal [&>li]:mt-2">
                          {children}
                        </ol>
                      ),
                      table: ({ children }) => (
                        <div className="my-6 rounded border">
                          <Table>{children}</Table>
                        </div>
                      ),
                      li: ({ children }) => (
                        <li className="break-words">{children}</li>
                      ),
                      thead: ({ children }) => (
                        <TableHeader>{children}</TableHeader>
                      ),
                      tbody: ({ children }) => (
                        <TableBody>{children}</TableBody>
                      ),
                      tfoot: ({ children }) => (
                        <TableFooter>{children}</TableFooter>
                      ),
                      tr: ({ children }) => <TableRow>{children}</TableRow>,
                      th: ({ children }) => <TableHead>{children}</TableHead>,
                      td: ({ children }) => <TableCell>{children}</TableCell>,
                      caption: ({ children }) => (
                        <TableCaption>{children}</TableCaption>
                      ),
                      hr: () => <hr className="my-6" />,
                      code: ({ children }) => (
                        <code className="rounded bg-muted px-1 py-0.5">
                          {children}
                        </code>
                      ),
                      pre: ({ children }) => (
                        <pre className="my-6 max-w-full overflow-x-auto rounded-md bg-muted p-4">
                          {children}
                        </pre>
                      ),
                    }}
                    remarkPlugins={[remarkGfm, remarkGroupCodeOnlyParagraphs]}
                  >
                    {proposal.description}
                  </ReactMarkdown>
                </TabsContent>
              )}

              {/* Executable code */}
              {proposal && (
                <TabsContent value="calldata">
                  <ProposalCalldata proposal={proposal} />
                </TabsContent>
              )}
            </CardContent>
          </Tabs>
        </Card>

        {/* Votes */}
        <Card
          className="sticky top-6 overflow-y-scroll rounded-xl shadow-custom-card lg:h-[calc(100svh-3rem)]"
          id="votes"
        >
          <VotingCardHeader proposal={summary} />

          <CardContent className="space-y-4">
            {proposal
              ? proposal.votes.map((vote) => {
                  return <ProposalVote key={vote.id} vote={vote} />
                })
              : !error && <VoteSkeletons />}
          </CardContent>
        </Card>
      </div>

      <Footer />
    </>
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

function VotingCardHeader({ proposal }: { proposal: EnhancedProposalSummary }) {
  return (
    <CardHeader className="space-y-2">
      <CardTitle className="mb-4">Votes</CardTitle>

      <VoteBar proposal={proposal} voteType="for" />

      <VoteBar proposal={proposal} voteType="against" />

      {parseVotes(proposal.abstainVotes) > 0 && (
        <VoteBar proposal={proposal} voteType="abstain" />
      )}

      {/* Quorum bar */}
      <div className="relative overflow-hidden rounded bg-zinc-100">
        <div className="relative z-10 flex justify-between gap-2 p-2 text-sm capitalize leading-none">
          <Typography className="font-medium">
            {getQuorumProgress(proposal)}%
          </Typography>

          <Typography>Quorum</Typography>
        </div>

        <div
          className="absolute left-0 top-0 z-0 h-full rounded bg-zinc-200"
          style={{
            width: `${getQuorumProgress(proposal)}%`,
          }}
        />
      </div>
    </CardHeader>
  )
}
