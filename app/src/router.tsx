import type { QueryClient } from '@tanstack/react-query'
import {
  Outlet,
  type RouterHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  lazyRouteComponent,
} from '@tanstack/react-router'

import { NotFound, OfflineBanner } from '@/components/states'
import { isValidProposalId } from '@/lib/api'
import { proposalQuery, proposalsQuery } from '@/lib/queries'
import { Home } from '@/routes/Home'

type RouterContext = { queryClient: QueryClient }

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: () => (
    <>
      <Outlet />
      <OfflineBanner />
    </>
  ),
  notFoundComponent: () => (
    <div className="container">
      <NotFound />
    </div>
  ),
})

// Loaders only start the fetch. Pages render right away with whatever is
// cached and show their own loading states, so navigating never waits on the
// network. With `defaultPreload: 'intent'`, hovering a link starts it early.
const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(proposalsQuery())
  },
  component: Home,
})

export const proposalRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/proposal/$id',
  loader: ({ context, params }) => {
    if (isValidProposalId(params.id)) {
      void context.queryClient.prefetchQuery(proposalQuery(params.id))
    }
  },
  // Markdown rendering and calldata decoding stay out of the home page's bundle
  component: lazyRouteComponent(
    () => import('@/routes/Proposal'),
    'ProposalPage'
  ),
})

const routeTree = rootRoute.addChildren([indexRoute, proposalRoute])

export function createAppRouter(
  queryClient: QueryClient,
  history?: RouterHistory
) {
  return createRouter({
    routeTree,
    history,
    context: { queryClient },
    defaultPreload: 'intent',
    // React Query decides when data is stale, so always run loaders
    defaultPreloadStaleTime: 0,
    scrollRestoration: true,
  })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>
  }
}
