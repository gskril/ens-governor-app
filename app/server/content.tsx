/**
 * Each page's content for `#root`, rendered with the app's own components so
 * crawlers can read it and the page looks the same once the app replaces it.
 */
import type { EnhancedProposal, EnhancedProposalSummary } from 'indexer/types'
import type { Root } from 'mdast'
import { toString } from 'mdast-util-to-string'
import { renderToString } from 'react-dom/server'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'

import {
  ConnectToVoteButton,
  ConnectWalletButton,
} from '@/components/ConnectButtons'
import { Footer } from '@/components/Footer'
import { HomeHeader } from '@/components/HomeHeader'
import {
  BACK_LINK_CLASS,
  BackLinkContent,
  ProposalLayout,
  ProposalNav,
} from '@/components/ProposalLayout'
import { ProposalMarkdown } from '@/components/ProposalMarkdown'
import {
  PROPOSAL_TITLE_CLASS,
  ProposalRow,
  ProposalTable,
} from '@/components/ProposalTable'
import { TabsContent } from '@/components/ui/tabs'

export function renderHomeContent(proposals: EnhancedProposalSummary[]) {
  return render(
    <div className="container">
      <HomeHeader />

      <div className="rounded-xl border shadow-custom-card">
        <ProposalTable>
          {proposals.map((proposal) => (
            <ProposalRow
              key={proposal.id}
              proposal={proposal}
              title={
                <a
                  href={`/proposal/${proposal.id}`}
                  className={PROPOSAL_TITLE_CLASS}
                >
                  {proposal.title}
                </a>
              }
            />
          ))}
        </ProposalTable>
      </div>

      <Footer />
    </div>
  )
}

/** As a visitor without a wallet sees it. ENS names and votes load later. */
export function renderProposalContent(proposal: EnhancedProposal) {
  return render(
    <div className="container">
      <ProposalNav
        backLink={
          <a href="/" className={BACK_LINK_CLASS}>
            <BackLinkContent />
          </a>
        }
        connectButton={<ConnectWalletButton />}
      />

      <ProposalLayout
        summary={proposal}
        actions={proposal.status === 'active' && <ConnectToVoteButton />}
        description={
          <TabsContent value="body">
            <ProposalMarkdown>{proposal.description}</ProposalMarkdown>
          </TabsContent>
        }
        votes={null}
      />
    </div>
  )
}

/** The first ~160 characters of a proposal's text, for its meta description */
export function summarize(markdown: string) {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown) as Root
  const text = tree.children
    // Paragraphs, skipping the forum link most descriptions start with
    .filter((node) => node.type === 'paragraph')
    .filter((node) => node.children.some((child) => child.type !== 'link'))
    .map((node) => toString(node, { includeHtml: false }))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()

  return text.length > 160 ? `${text.slice(0, 159).trimEnd()}…` : text
}

/**
 * Without the empty comments React puts between pieces of text for
 * hydration, which the app doesn't do.
 */
function render(element: React.ReactElement) {
  return renderToString(element).replaceAll('<!-- -->', '')
}
