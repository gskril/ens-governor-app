import { useQuery } from '@tanstack/react-query'
import { EnhancedProposalWithVotes } from 'indexer/types'

export function useProposal(id: string) {
  return useQuery({
    queryKey: ['proposal', id],
    queryFn: async () => {
      return await getProposal(id)
    },
  })
}

export async function getProposal(id: string) {
  const path = `/proposals/${id}`
  const url = new URL(path, process.env.NEXT_PUBLIC_INDEXER_URL).toString()

  try {
    const response = await fetch(url, { next: { revalidate: 10 } })
    if (!response.ok) return null

    return (await response.json()) as EnhancedProposalWithVotes
  } catch {
    return null
  }
}
