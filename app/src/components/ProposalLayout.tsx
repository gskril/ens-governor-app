/*
 * The proposal page's layout. Also rendered by the server
 * (server/content.tsx), so the page doesn't move when the app takes over.
 * Anything that needs the wallet or the router is passed in, since the server
 * has neither.
 */
import type { EnhancedProposalSummary } from 'indexer/types'
import { ArrowDown, ArrowLeft } from 'lucide-react'

import { Footer } from '@/components/Footer'
import { ProposalStatus } from '@/components/ProposalStatus'
import { VoteBar } from '@/components/VoteBar'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Typography } from '@/components/ui/typography'
import {
  formatTimestamp,
  getQuorumProgress,
  nameWithFallback,
  parseVotes,
} from '@/lib/utils'

export const BACK_LINK_CLASS =
  'flex w-fit items-center gap-2 font-semibold text-zinc-500'

/** What goes inside the link back to the proposal list */
export function BackLinkContent() {
  return (
    <>
      <ArrowLeft className="size-5" />
      <span className="hidden sm:block">All Proposals</span>
      <span className="block sm:hidden">Home</span>
    </>
  )
}

export function ProposalNav({
  backLink,
  connectButton,
}: {
  backLink: React.ReactNode
  connectButton: React.ReactNode
}) {
  return (
    <div className="flex items-center justify-between">
      {backLink}
      {connectButton}
    </div>
  )
}

type LayoutProps = {
  summary: EnhancedProposalSummary
  /** The proposer's ENS name, once it has loaded */
  proposerName?: string | null
  /** Vote, queue or execute, for proposals where one of those is possible */
  actions?: React.ReactNode
  /** The contents of the description card, i.e. its tabs */
  description: React.ReactNode
  /** The list of votes under the totals */
  votes: React.ReactNode
}

export function ProposalLayout({
  summary,
  proposerName,
  actions,
  description,
  votes,
}: LayoutProps) {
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
            {/* Tall enough for the avatar, so the page doesn't move when the
                ENS name loads */}
            <Typography className="flex min-h-6 items-center text-sm">
              <span className="hidden sm:block">Proposed by</span>
              <span className="block sm:hidden">By</span>
              <div className="mx-1.5 flex items-center gap-1">
                {proposerName && (
                  <img
                    src={`https://ens-api.gregskril.com/avatar/${proposerName}?width=48`}
                    alt={proposerName}
                    className="size-6 rounded-full object-cover"
                  />
                )}
                <a
                  href={`https://etherscan.io/address/${summary.proposer}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold hover:underline"
                >
                  {nameWithFallback(proposerName, summary.proposer)}
                </a>
              </div>
              <span className="hidden sm:block">
                on {formatTimestamp(summary.createdAtTimestamp)}
              </span>
            </Typography>
          </div>
        </div>

        {['active', 'succeeded', 'queued'].includes(summary.status) && (
          <div className="lg:w-fit lg:justify-self-end">{actions}</div>
        )}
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

            <CardContent className="px-3 pb-4 pt-2">{description}</CardContent>
          </Tabs>
        </Card>

        {/* Votes */}
        <Card
          className="sticky top-6 overflow-y-scroll rounded-xl shadow-custom-card lg:h-[calc(100svh-3rem)]"
          id="votes"
        >
          <VotingCardHeader proposal={summary} />

          <CardContent className="space-y-4">{votes}</CardContent>
        </Card>
      </div>

      <Footer />
    </>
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
