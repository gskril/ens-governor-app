// Pages as markdown, for agents: denser than the HTML, and with the votes and
// onchain actions the app only loads in the browser
import type {
  EnhancedProposalSummary,
  EnhancedProposalWithVotes,
} from 'indexer/types'
import { formatEther } from 'viem'

import { parseVotes } from '@/lib/utils'

import { BASE_URL } from './head'

const SUPPORT = ['Against', 'For', 'Abstain']

export function homeMarkdown(proposals: EnhancedProposalSummary[]) {
  return lines(
    '# ENS DAO Proposals',
    '',
    `The ${proposals.length} latest proposals to the ENS DAO, newest first. Each link has the full text, onchain actions and votes. Votes are in ENS.`,
    '',
    '| Proposal | Status | Voting ends | For | Against | Abstain |',
    '| --- | --- | --- | --: | --: | --: |',
    ...proposals.map((p) =>
      row(
        `[${cell(p.title)}](${BASE_URL}/proposal/${p.id}.md)`,
        p.status,
        date(p.endTimestamp),
        ens(p.forVotes),
        ens(p.againstVotes),
        ens(p.abstainVotes)
      )
    )
  )
}

/** `json` is the indexer's URL for the proposal, with the full calldata */
export function proposalMarkdown(p: EnhancedProposalWithVotes, json: string) {
  const events = [
    ['Queued', p.queuedAtTimestamp],
    ['Executed', p.executedAtTimestamp],
    ['Canceled', p.canceledAtTimestamp],
  ] as const

  return lines(
    `# ${p.title}`,
    '',
    `- Status: ${p.status}`,
    `- Proposer: ${p.proposer}`,
    `- Voting: ${date(p.startTimestamp)} to ${date(p.endTimestamp)}`,
    ...events.flatMap(([event, at]) => (at ? `- ${event}: ${date(at)}` : [])),
    `- Votes: ${ens(p.forVotes)} for, ${ens(p.againstVotes)} against, ${ens(p.abstainVotes)} abstain (ENS)`,
    `- Quorum: ${ens(p.quorum)} ENS of for and abstain votes, ${p.quorumReached ? 'reached' : 'not reached'}`,
    `- Web: ${BASE_URL}/proposal/${p.id}`,
    '',
    '## Onchain actions',
    '',
    ...p.targets.map((target, i) =>
      lines(
        `${i + 1}. Call ${target}${p.signatures[i] ? ` \`${p.signatures[i]}\`` : ''} with ${formatEther(BigInt(p.values[i]))} ETH and calldata:`,
        `   ${calldata(p.calldatas[i], json)}`
      )
    ),
    `## Votes (${p.votes.length})`,
    '',
    ...(p.votes.length
      ? [
          '| Voter | Vote | ENS | Reason |',
          '| --- | --- | --: | --- |',
          ...p.votes.map((v) =>
            row(v.voter, SUPPORT[v.support], ens(v.weight), cell(v.reason))
          ),
          '',
        ]
      : []),
    '## Description',
    '',
    p.description
  )
}

/** Long calldata (some is over 100 KB) is only useful decoded */
function calldata(data: string, json: string) {
  if (data.length <= 1000) return `\`${data}\``
  return `\`${data.slice(0, 10)}…\` (${(data.length - 2) / 2} bytes, in full at ${json})`
}

const lines = (...parts: string[]) => parts.join('\n') + '\n'
const row = (...cells: string[]) => `| ${cells.join(' | ')} |`
/** Literal text that can't end a link or a table cell early */
const cell = (text: string) =>
  text.replace(/\s+/g, ' ').replace(/[\\[\]|]/g, '\\$&')
const ens = (votes: string) => parseVotes(votes).toLocaleString('en-US')
const date = (timestamp: string) =>
  `${new Date(Number(timestamp) * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`
