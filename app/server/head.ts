/**
 * The `<head>` tags that link previews (X, Discord, Slack, Farcaster, etc)
 * read. Those crawlers don't run JavaScript, so the server writes them into
 * the page instead of the app. Shared by the server and the Vite dev server.
 */

export const BASE_URL = 'https://dao.ens.gregskril.com'

const DEFAULT_TITLE = 'ENS DAO Proposals'
const DESCRIPTION = 'View and participate in the governance of ENS DAO'
const OG_IMAGE = `${BASE_URL}/img/opengraph.jpg`

export const HEAD_PLACEHOLDER = '<!--app-head-->'

export type HeadOptions = {
  /** Title of the proposal on the page, if any */
  proposalTitle?: string
  /** Path of the page, for the Farcaster frame */
  path?: string
  /** Asks crawlers not to index the page, e.g. for a 404 */
  noindex?: boolean
  /** Indexer responses the page is going to fetch, to start them right away */
  preload?: string[]
}

export function proposalPageTitle(proposalTitle?: string) {
  return proposalTitle ? `ENS DAO | ${proposalTitle}` : DEFAULT_TITLE
}

export function renderHead({
  proposalTitle,
  path = '/',
  noindex = false,
  preload = [],
}: HeadOptions = {}) {
  const title = proposalPageTitle(proposalTitle)
  const isProposal = path.startsWith('/proposal/')

  const frame = {
    version: 'next',
    imageUrl: OG_IMAGE,
    button: {
      title: isProposal ? 'View Proposal' : 'View Proposals',
      action: {
        type: 'launch_frame',
        name: 'ENS DAO Governance',
        url: path === '/' ? BASE_URL : `${BASE_URL}${path}`,
        splashImageUrl: `${BASE_URL}/img/logo-square.svg`,
        splashBackgroundColor: '#f7f7f7',
      },
    },
  }

  const tags = [
    `<title>${escapeHtml(title)}</title>`,
    meta('name', 'description', DESCRIPTION),
    noindex ? meta('name', 'robots', 'noindex') : null,
    meta('property', 'og:title', title),
    meta('property', 'og:description', DESCRIPTION),
    meta('property', 'og:image', OG_IMAGE),
    meta('name', 'twitter:card', 'summary_large_image'),
    meta('name', 'twitter:title', title),
    meta('name', 'twitter:description', DESCRIPTION),
    meta('name', 'twitter:image', OG_IMAGE),
    meta('name', 'fc:frame', JSON.stringify(frame)),
    ...preload.map(
      (url) =>
        `<link rel="preload" href="${escapeHtml(url)}" as="fetch" crossorigin="anonymous" />`
    ),
  ]

  return tags.filter(Boolean).join('\n    ')
}

export function injectHead(template: string, options: HeadOptions = {}) {
  if (!template.includes(HEAD_PLACEHOLDER)) {
    throw new Error(`index.html is missing ${HEAD_PLACEHOLDER}`)
  }

  return template.replace(HEAD_PLACEHOLDER, () => renderHead(options))
}

function meta(attribute: 'name' | 'property', key: string, content: string) {
  return `<meta ${attribute}="${key}" content="${escapeHtml(content)}" />`
}

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
