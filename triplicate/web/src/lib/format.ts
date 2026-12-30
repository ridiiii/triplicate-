import type { QuoteEvent } from '../../../shared/types.js'

export { formatMoney } from '../../../shared/money.js'

const parse = (value: string) => new Date(value.length === 10 ? `${value}T00:00:00` : value)
export const formatDate = (value: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(parse(value))
export const formatDateTime = (value: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(parse(value))

export function timeAgo(value: string) {
  const seconds = (Date.now() - parse(value).getTime()) / 1000
  if (seconds < 45) return 'just now'
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} min ago`
  if (seconds < 86_400) return `${Math.round(seconds / 3600)} h ago`
  const days = Math.round(seconds / 86_400)
  return days === 1 ? 'yesterday' : days < 14 ? `${days} days ago` : formatDate(value)
}

const WHO = { claude: 'Claude', owner: 'You', client: 'Client' } as const
const DID: Record<string, string> = {
  created: 'wrote this quote', edited: 'edited it', published: 'published the link', withdrawn: 'took the link offline',
  viewed: 'opened it for the first time', asked: 'asked a question', replied: 'replied', signed: 'signed', declined: 'declined',
}
export const describeEvent = (event: QuoteEvent) => `${WHO[event.actor]} ${DID[event.type] ?? event.type}`

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
