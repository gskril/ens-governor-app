/**
 * A plain version of each page's main content, written into `#root` so
 * search engines and other crawlers that don't run JavaScript can read it.
 * The app replaces it as soon as it starts (`createRoot` clears the element).
 *
 * It uses the app's own components and classes, so it looks like a simpler
 * version of the page rather than unstyled text while the JavaScript loads.
 */
import type { Paragraph, Root, RootContent } from 'mdast'
import { toString } from 'mdast-util-to-string'
import { renderToString } from 'react-dom/server'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'

import { HomeHeader } from '@/components/HomeHeader'
import { ProposalMarkdown } from '@/components/ProposalMarkdown'
import { Typography } from '@/components/ui/typography'

export type ProposalListItem = {
  id: string
  title: string
  status?: string
}

export type ProposalDetail = {
  id: string
  title: string
  description: string
  proposer: string
  createdAtTimestamp: string
}

export function renderHomeContent(proposals: ProposalListItem[]) {
  return renderToString(
    <main className="container">
      <HomeHeader />

      <ul className="rounded-xl border bg-card shadow-custom-card">
        {proposals.map((proposal) => (
          <li
            key={proposal.id}
            className="flex flex-col gap-1 border-b p-4 last:border-b-0"
          >
            {proposal.status && (
              <span className="text-xs font-semibold uppercase text-zinc-500">
                {proposal.status}
              </span>
            )}
            <a
              href={`/proposal/${proposal.id}`}
              className="font-medium hover:underline"
            >
              {proposal.title}
            </a>
          </li>
        ))}
      </ul>
    </main>
  )
}

export function renderProposalContent(proposal: ProposalDetail) {
  const created = new Date(Number(proposal.createdAtTimestamp) * 1000)

  return renderToString(
    <div className="container">
      <nav className="py-1">
        <a href="/" className="font-semibold text-zinc-500">
          All Proposals
        </a>
      </nav>

      <main>
        <article>
          <header className="flex flex-col gap-4 py-4">
            <Typography as="h1">{proposal.title}</Typography>
            <p className="text-sm">
              Proposed by{' '}
              <a
                href={`https://etherscan.io/address/${proposal.proposer}`}
                className="font-semibold"
              >
                {proposal.proposer}
              </a>{' '}
              on{' '}
              <time dateTime={created.toISOString()}>
                {created.toLocaleDateString('en-US', {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                  timeZone: 'UTC',
                })}
              </time>
            </p>
          </header>

          <div className="overflow-x-auto rounded-xl border bg-card p-6 shadow-custom-card">
            <ProposalMarkdown>{proposal.description}</ProposalMarkdown>
          </div>
        </article>
      </main>
    </div>
  )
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
