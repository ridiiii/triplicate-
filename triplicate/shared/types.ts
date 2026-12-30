import type { Totals } from './money.js'
import type { BusinessInput, ItemInput, QuoteStatus, RateInput } from './schemas.js'

export interface QuoteItem extends ItemInput {
  id: string
  lineTotal: number
}

export interface QuoteMessage {
  id: string
  author: 'client' | 'owner'
  body: string
  createdAt: string
}

export type Actor = 'claude' | 'owner' | 'client'

export interface QuoteEvent {
  id: string
  type: string
  actor: Actor
  detail: string
  createdAt: string
}

export interface Signature {
  name: string
  signedAt: string
  ip: string
  documentHash: string
}

export interface QuoteSummary {
  id: string
  number: string
  title: string
  clientName: string
  clientCompany: string
  status: QuoteStatus
  currency: string
  total: number
  validUntil: string
  createdBy: 'claude' | 'owner'
  isSample: boolean
  viewCount: number
  lastViewedAt: string | null
  unansweredMessage: boolean
  createdAt: string
  updatedAt: string
  sentAt: string | null
  closedAt: string | null
}

export interface Quote extends QuoteSummary {
  clientEmail: string
  intro: string
  terms: string
  discountPercent: number
  taxLabel: string
  taxPercent: number
  depositPercent: number
  items: QuoteItem[]
  totals: Totals
  version: number
  clientLink: string | null
  signature: Signature | null
  declineReason: string
  messages: QuoteMessage[]
  events: QuoteEvent[]
}

/** What an anonymous visitor with the link may see. */
export type PublicQuote = Pick<
  Quote,
  | 'number' | 'title' | 'clientName' | 'clientCompany' | 'status' | 'currency' | 'validUntil' | 'intro' | 'terms'
  | 'discountPercent' | 'taxLabel' | 'taxPercent' | 'depositPercent' | 'items' | 'totals' | 'version' | 'messages' | 'sentAt'
> & {
  business: { name: string; contactLine: string }
  signature: Pick<Signature, 'name' | 'signedAt' | 'documentHash'> | null
}

export interface Account extends BusinessInput {
  id: string
  email: string
}

export interface Rate extends RateInput {
  id: string
}

export interface Pipeline {
  currency: string
  draft: { count: number; value: number }
  sent: { count: number; value: number }
  signed: { count: number; value: number }
  expired: { count: number; value: number }
  declined: { count: number; value: number }
  winRatePercent: number | null
  medianDaysToSign: number | null
  signedByMonth: { month: string; value: number; count: number }[]
  otherCurrencies: { currency: string; waiting: number; signed: number }[]
  sampleCount: number
}

export interface Dashboard {
  pipeline: Pipeline
  needsYou: { quote: QuoteSummary; reason: 'question' | 'check' | 'expiring' | 'expired' }[]
  activity: (QuoteEvent & { quoteId: string; quoteNumber: string; clientLabel: string })[]
}

export interface Connection {
  id: string
  clientName: string
  createdAt: string
  lastUsedAt: string | null
}
