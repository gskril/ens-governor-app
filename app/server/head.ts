// Head tags for search engines and link previews, which don't run JavaScript

export const BASE_URL = 'https://dao.ens.gregskril.com'
const DESCRIPTION = 'View and participate in the governance of ENS DAO'
const OG_IMAGE = `${BASE_URL}/img/opengraph.jpg`

export const HEAD_PLACEHOLDER = '<!--app-head-->'
export const CONTENT_PLACEHOLDER = '<!--app-content-->'

export type PageOptions = {
  proposalTitle?: string
  description?: string
  noindex?: boolean
  /** Indexer URLs the page will fetch, so the browser can start right away */
  preload?: string[]
  /** HTML for `#root`, which the app replaces */
  content?: string
  /** The page as markdown, for agents */
  markdownUrl?: string
}

/** Fills in the built index.html for one page */
export function renderPage(
  template: string,
  {
    proposalTitle,
    description = DESCRIPTION,
    noindex,
    preload = [],
    content = '',
    markdownUrl,
  }: PageOptions = {}
) {
  const title = proposalTitle
    ? `ENS DAO | ${proposalTitle}`
    : 'ENS DAO Proposals'
  const meta = (attr: string, key: string, value: string) =>
    `<meta ${attr}="${key}" content="${escapeHtml(value)}" />`

  const head = [
    `<title>${escapeHtml(title)}</title>`,
    meta('name', 'description', description),
    noindex && meta('name', 'robots', 'noindex'),
    meta('property', 'og:title', title),
    meta('property', 'og:description', description),
    meta('property', 'og:image', OG_IMAGE),
    meta('name', 'twitter:card', 'summary_large_image'),
    markdownUrl &&
      `<link rel="alternate" type="text/markdown" href="${escapeHtml(markdownUrl)}" />`,
    ...preload.map(
      (url) =>
        `<link rel="preload" href="${escapeHtml(url)}" as="fetch" crossorigin="anonymous" />`
    ),
  ]

  // Functions, so `$` in the content isn't treated as a replacement pattern
  return template
    .replace(HEAD_PLACEHOLDER, () => head.filter(Boolean).join('\n    '))
    .replace(CONTENT_PLACEHOLDER, () => content)
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
