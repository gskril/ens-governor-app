import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useEffect } from 'react'

import { Footer } from '@/components/Footer'
import { HomeHeader } from '@/components/HomeHeader'
import {
  PROPOSAL_TITLE_CLASS,
  ProposalRow,
  ProposalTableHeader,
} from '@/components/ProposalTable'
import { ErrorState, RefreshError, Skeleton } from '@/components/states'
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table'
import { proposalsQuery } from '@/lib/queries'

const SKELETON_ROWS = 8

export function Home() {
  const proposals = useQuery(proposalsQuery())

  useEffect(() => {
    document.title = 'ENS DAO Proposals'
  }, [])

  return (
    <div className="container">
      <HomeHeader />

      {proposals.isRefetchError && (
        <RefreshError
          onRetry={() => proposals.refetch()}
          isRetrying={proposals.isFetching}
        />
      )}

      <div className="rounded-xl border shadow-custom-card">
        {proposals.isError && !proposals.data ? (
          <ErrorState
            error={proposals.error}
            onRetry={() => proposals.refetch()}
            isRetrying={proposals.isFetching}
          />
        ) : (
          <Table aria-busy={proposals.isPending}>
            <ProposalTableHeader />
            <TableBody>
              {proposals.isPending && <SkeletonRows />}

              {proposals.data?.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={4}
                    className="py-16 text-center text-zinc-500"
                  >
                    No proposals yet.
                  </TableCell>
                </TableRow>
              )}

              {proposals.data?.map((proposal) => (
                <ProposalRow
                  key={proposal.id}
                  proposal={proposal}
                  title={
                    <Link
                      to="/proposal/$id"
                      params={{ id: proposal.id }}
                      className={PROPOSAL_TITLE_CLASS}
                    >
                      {proposal.title}
                    </Link>
                  }
                />
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      <Footer />
    </div>
  )
}

function SkeletonRows() {
  return Array.from({ length: SKELETON_ROWS }, (_, index) => (
    <TableRow key={index} data-testid="skeleton-row">
      <TableCell className="space-y-1.5">
        <Skeleton className="h-5 w-16 lg:hidden" />
        <Skeleton className="h-4 w-14" />
      </TableCell>
      <TableCell>
        <Skeleton className="h-4 w-full max-w-md" />
      </TableCell>
      <TableCell className="hidden lg:table-cell">
        <Skeleton className="h-5 w-20" />
      </TableCell>
      <TableCell className="hidden md:table-cell">
        <div className="flex flex-col items-end gap-1.5">
          <Skeleton className="h-4 w-10" />
          <Skeleton className="h-3 w-14" />
        </div>
      </TableCell>
    </TableRow>
  ))
}
