import { toMajor } from '../../shared/money.js'
import type { Account, Dashboard, Pipeline } from '../../shared/types.js'
import { database } from '../db/client.js'
import * as quotes from '../models/quotes.js'

export async function getPipeline(account: Account): Promise<Pipeline> {
  const db = await database()
  const rows = await quotes.selectPipelineRows(db, account.id)
  const months = await quotes.selectSignedByMonth(db, account.id, account.currency)
  const facts = await quotes.selectSigningFacts(db, account.id)

  const cell = (status: string, currency: string = account.currency) => {
    const row = rows.find((r) => r.status === status && r.currency === currency)
    return { count: row?.count ?? 0, value: toMajor(row?.value ?? 0) }
  }
  const countAll = (status: string) => rows.filter((r) => r.status === status).reduce((n, r) => n + r.count, 0)
  const closed = countAll('signed') + countAll('declined') + countAll('expired')

  const now = new Date()
  const signedByMonth = Array.from({ length: 6 }, (_, i) => {
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1)).toISOString().slice(0, 7)
    const row = months.find((m) => m.month === month)
    return { month, value: toMajor(row?.value ?? 0), count: row?.count ?? 0 }
  })

  return {
    currency: account.currency,
    draft: cell('draft'),
    sent: cell('sent'),
    signed: cell('signed'),
    expired: cell('expired'),
    declined: cell('declined'),
    winRatePercent: closed ? Math.round((countAll('signed') / closed) * 100) : null,
    medianDaysToSign: facts.medianDays === null ? null : Math.round(facts.medianDays * 10) / 10,
    signedByMonth,
    otherCurrencies: [...new Set(rows.map((r) => r.currency))]
      .filter((currency) => currency !== account.currency)
      .map((currency) => ({ currency, waiting: cell('sent', currency).value, signed: cell('signed', currency).value })),
    sampleCount: facts.samples,
  }
}

export async function getDashboard(account: Account): Promise<Dashboard> {
  const db = await database()
  const all = await quotes.selectSummaries(db, account.id, {})
  const soon = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)
  const needsYou = all.flatMap((quote): Dashboard['needsYou'] => {
    if (quote.unansweredMessage && quote.status !== 'draft') return [{ quote, reason: 'question' }]
    if (quote.status === 'draft' && quote.createdBy === 'claude') return [{ quote, reason: 'check' }]
    if (quote.status === 'expired') return [{ quote, reason: 'expired' }]
    if (quote.status === 'sent' && quote.validUntil <= soon) return [{ quote, reason: 'expiring' }]
    return []
  })
  const order = { question: 0, expiring: 1, check: 2, expired: 3 }
  needsYou.sort((a, b) => order[a.reason] - order[b.reason])
  return { pipeline: await getPipeline(account), needsYou: needsYou.slice(0, 8), activity: await quotes.selectRecentActivity(db, account.id) }
}
