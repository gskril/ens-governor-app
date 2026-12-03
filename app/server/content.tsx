/**
 * Each page's content, written into `#root` so search engines and other
 * crawlers that don't run JavaScript can read it. It shows while the
 * JavaScript loads, then the app replaces it (`createRoot` clears the
 * element).
 *
 * It renders the app's own components with the same data, so the page looks
 * the same before and after and nothing moves when the app takes over.
 */
import type { EnhancedProposalSummary } from 'indexer/types'
import type { Paragraph, Root, RootContent } from 'mdast'
import { toString } from 'mdast-util-to-string'
import { renderToString } from 'react-dom/server'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'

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
  ProposalTableHeader,
} from '@/components/ProposalTable'
import { Button } from '@/components/ui/button'
import { Table, TableBody } from '@/components/ui/table'
import { TabsContent } from '@/components/ui/tabs'

export function renderHomeContent(proposals: EnhancedProposalSummary[]) {
  // Same markup as src/routes/Home.tsx once the list has loaded
  return render(
    <div className="container">
      <HomeHeader />

      <div className="rounded-xl border shadow-custom-card">
        <Table aria-busy={false}>
          <ProposalTableHeader />
          <TableBody>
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
          </TableBody>
        </Table>
      </div>

      <Footer />
    </div>
  )
}

/** The expensive part of a proposal page, which never changes */
export function renderDescription(markdown: string) {
  return render(<ProposalMarkdown>{markdown}</ProposalMarkdown>)
}

/**
 * Same markup as src/routes/Proposal.tsx for a visitor without a wallet
 * connected. ENS names and the list of votes need the app, so they fill in
 * once it starts, in places that don't move the rest of the page.
 */
export function renderProposalContent(
  proposal: EnhancedProposalSummary,
  /** From renderDescription() */
  descriptionHtml: string
) {
  return render(
    <div className="container">
      <ProposalNav
        backLink={
          <a href="/" className={BACK_LINK_CLASS}>
            <BackLinkContent />
          </a>
        }
        connectButton={
          <Button className="rounded-full px-4">Connect Wallet</Button>
        }
      />

      <ProposalLayout
        summary={proposal}
        actions={
          proposal.status === 'active' && (
            <Button variant="primary" className="font-bold">
              Connect to Vote
            </Button>
          )
        }
        description={
          <TabsContent
            value="body"
            dangerouslySetInnerHTML={{ __html: descriptionHtml }}
          />
        }
        votes={null}
      />
    </div>
  )
}

/**
 * React separates adjacent pieces of text (`{votes}%`) with empty comments so
 * it can hydrate them. The app replaces this markup instead of hydrating it,
 * so they're left out. Text from proposals can't produce one, since React
 * escapes it.
 */
function render(element: React.ReactElement) {
  return renderToString(element).replaceAll('<!-- -->', '')
}

/**
 * The opening text of a proposal, for its meta description. Skips headings,
 * tables and code, which make poor search snippets.
 */
export function summarizeDescription(markdown: string, maxLength = 160) {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown) as Root

  let text = ''
  for (const node of tree.children) {
    if (!isProse(node)) continue
    // Keep list items apart, since toString() runs them together
    const parts = node.type === 'list' ? node.children : [node]
    const nodeText = parts
      .map((part) => toString(part, { includeHtml: false }))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (!nodeText) continue
    text = text ? `${text} ${nodeText}` : nodeText
    if (text.length >= maxLength) break
  }

  if (text.length <= maxLength) return text || undefined

  // Cut at a word boundary, leaving room for the ellipsis
  const cut = text.slice(0, maxLength - 1)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > maxLength / 2 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;:]+$/, '')}…`
}

function isProse(node: RootContent) {
  if (node.type === 'paragraph') return !isLinkOnly(node)
  return node.type === 'blockquote' || node.type === 'list'
}

/** Many descriptions open with a bare link to the forum thread */
function isLinkOnly(paragraph: Paragraph) {
  return paragraph.children.every(
    (child) =>
      child.type === 'link' || (child.type === 'text' && !child.value.trim())
  )
}
