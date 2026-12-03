import type { EnhancedProposalSummary } from 'indexer/types'

import { ProposalStatus } from '@/components/ProposalStatus'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  bigintToFormattedString,
  formatTimestamp,
  getPercentageOfTotalVotes,
  getTotalVotes,
} from '@/lib/utils'

// Shared with the server (server/content.tsx)

export const PROPOSAL_TITLE_CLASS =
  'font-medium hover:underline group-hover:text-primary-brand'

export function ProposalTable({
  busy = false,
  children,
}: {
  busy?: boolean
  children: React.ReactNode
}) {
  return (
    <Table aria-busy={busy}>
      <TableHeader>
        <TableRow>
          <TableHead className="w-36">Created</TableHead>
          <TableHead>Title</TableHead>
          <TableHead className="hidden w-36 lg:table-cell">Status</TableHead>
          <TableHead className="hidden w-24 text-right md:table-cell">
            Votes
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>{children}</TableBody>
    </Table>
  )
}

type RowProps = {
  proposal: EnhancedProposalSummary
  /** A link to the proposal */
  title: React.ReactNode
}

export function ProposalRow({ proposal, title }: RowProps) {
  return (
    <TableRow className="group">
      <TableCell className="space-y-0.5">
        <ProposalStatus proposal={proposal} className="table-cell lg:hidden" />

        <span className="block">
          {formatTimestamp(proposal.createdAtTimestamp)}
        </span>
      </TableCell>
      {/* Not sure why max-w-0 is needed here, but it seems to work fine in all browsers */}
      <TableCell className="md:max-w-0 md:truncate">{title}</TableCell>
      <TableCell className="hidden lg:table-cell">
        <ProposalStatus proposal={proposal} />
      </TableCell>
      <TableCell className="hidden space-y-1 text-right md:table-cell">
        <span>{bigintToFormattedString(getTotalVotes(proposal))}</span>

        <div className="flex items-center gap-1 text-xs font-semibold leading-none">
          <span className="text-green-600">
            {getPercentageOfTotalVotes(proposal.forVotes, proposal)}%
          </span>
          <span className="text-zinc-200">|</span>
          <span className="text-destructive">
            {getPercentageOfTotalVotes(proposal.againstVotes, proposal)}%
          </span>
        </div>
      </TableCell>
    </TableRow>
  )
}
