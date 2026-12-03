import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'

import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Typography } from '@/components/ui/typography'
import { remarkGroupCodeOnlyParagraphs } from '@/lib/remarkGroupCodeOnlyParagraphs'

const components: Components = {
  h1: ({ children }) => (
    <Typography as="h1" className="mb-6 lg:text-4xl">
      {children}
    </Typography>
  ),
  h2: ({ children }) => (
    <Typography as="h2" className="mb-2">
      {children}
    </Typography>
  ),
  h3: ({ children }) => <Typography as="h3">{children}</Typography>,
  h4: ({ children }) => <Typography as="h4">{children}</Typography>,
  h5: ({ children }) => <Typography as="h5">{children}</Typography>,
  h6: ({ children }) => <Typography as="h6">{children}</Typography>,
  p: ({ children }) => (
    <Typography as="p" className="break-words">
      {children}
    </Typography>
  ),
  a: ({ children, href }) => (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-primary-brand underline"
    >
      {children}
    </a>
  ),
  ul: ({ children }) => (
    <ul className="my-6 ml-6 list-disc [&>li]:mt-2">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="my-6 ml-6 list-decimal [&>li]:mt-2">{children}</ol>
  ),
  table: ({ children }) => (
    <div className="my-6 rounded border">
      <Table>{children}</Table>
    </div>
  ),
  li: ({ children }) => <li className="break-words">{children}</li>,
  thead: ({ children }) => <TableHeader>{children}</TableHeader>,
  tbody: ({ children }) => <TableBody>{children}</TableBody>,
  tfoot: ({ children }) => <TableFooter>{children}</TableFooter>,
  tr: ({ children }) => <TableRow>{children}</TableRow>,
  th: ({ children }) => <TableHead>{children}</TableHead>,
  td: ({ children }) => <TableCell>{children}</TableCell>,
  caption: ({ children }) => <TableCaption>{children}</TableCaption>,
  hr: () => <hr className="my-6" />,
  code: ({ children }) => (
    <code className="rounded bg-muted px-1 py-0.5">{children}</code>
  ),
  pre: ({ children }) => (
    <pre className="my-6 max-w-full overflow-x-auto rounded-md bg-muted p-4">
      {children}
    </pre>
  ),
}

const remarkPlugins = [remarkGfm, remarkGroupCodeOnlyParagraphs]

/**
 * A proposal's description. Also rendered by the server (server/content.tsx)
 * so crawlers that don't run JavaScript see the same markup.
 *
 * Descriptions are written by whoever submits the proposal. react-markdown
 * escapes raw HTML and drops unsafe link protocols like `javascript:`.
 */
export function ProposalMarkdown({ children }: { children: string }) {
  return (
    <ReactMarkdown components={components} remarkPlugins={remarkPlugins}>
      {children}
    </ReactMarkdown>
  )
}
