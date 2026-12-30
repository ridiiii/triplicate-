import type { CreateQuoteInput } from '../../shared/schemas.js'
import type { Account } from '../../shared/types.js'
import { itemInput } from '../../shared/schemas.js'
import { toMinor } from '../../shared/money.js'
import { database } from '../db/client.js'
import { conflict } from '../lib/errors.js'
import { sha256 } from '../lib/crypto.js'
import * as quotes from '../models/quotes.js'
import { createQuote } from './quotes.js'

/** Example quotes a person can load on purpose from the empty dashboard. They are flagged is_sample and labelled everywhere. */
const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000)
const day = (days: number) => daysFromNow(days).toISOString().slice(0, 10)
const items = (...list: Parameters<typeof itemInput.parse>[0][]) => list.map((item) => itemInput.parse(item))

interface Sample { quote: CreateQuoteInput; sentDaysAgo?: number; signedDaysAgo?: number; declinedDaysAgo?: number; signer?: string; question?: string; views?: number }

const samples = (): Sample[] => [
  {
    quote: {
      title: 'Clinic website redesign', clientName: 'Dr. Leena Varghese', clientCompany: 'Meridian Dental', validUntil: day(9),
      intro: 'Thanks for walking me through the clinic last week. This covers a new five-page site that lets patients find you and book without calling.',
      items: items(
        { name: 'Design and build', description: 'Five pages, mobile first, with your existing logo and photos.', quantity: 5, unit: 'page', unitPrice: 12000 },
        { name: 'Online booking set-up', description: 'Connects your calendar so patients can book open slots.', unitPrice: 18000 },
        { name: 'Copywriting', description: 'We interview you once and write all page text.', quantity: 5, unit: 'page', unitPrice: 3500, optional: true },
        { name: 'Care plan', description: 'Updates, backups and small changes for a year.', quantity: 12, unit: 'month', unitPrice: 2500, optional: true },
      ),
    },
    sentDaysAgo: 3, views: 4, question: 'Can the booking page send reminders on WhatsApp?',
  },
  {
    quote: {
      title: 'Product photography, spring range', clientName: 'Arjun Mehta', clientCompany: 'Loom & Lane', validUntil: day(2),
      intro: 'Forty products on white, plus a half day of styled shots for the campaign.',
      items: items(
        { name: 'Studio photos', description: 'White background, two angles each, retouched.', quantity: 40, unit: 'product', unitPrice: 650 },
        { name: 'Styled half day', description: 'Location, props and one model.', unitPrice: 32000 },
      ),
    },
    sentDaysAgo: 8, views: 2,
  },
  {
    quote: {
      title: 'Brand identity', clientName: 'Sana Qureshi', clientCompany: 'Third Wave Physio', validUntil: day(20),
      items: items({ name: 'Logo and identity', description: 'Two directions, one developed in full.', unitPrice: 65000 }, { name: 'Clinic signage artwork', unitPrice: 14000, optional: true, selected: true }),
    },
    sentDaysAgo: 12, signedDaysAgo: 10, signer: 'Sana Qureshi', views: 3,
  },
  {
    quote: {
      title: 'Annual report layout', clientName: 'Peter Lobo', clientCompany: 'Harbour Trust', validUntil: day(-30),
      items: items({ name: 'Layout and charts', quantity: 48, unit: 'page', unitPrice: 1400 }),
    },
    sentDaysAgo: 48, signedDaysAgo: 43, signer: 'Peter Lobo', views: 5,
  },
  {
    quote: {
      title: 'Packaging artwork', clientName: 'Mira Das', clientCompany: 'Kettle Lane Tea', validUntil: day(-60),
      items: items({ name: 'Carton artwork', quantity: 6, unit: 'variant', unitPrice: 9000 }),
    },
    sentDaysAgo: 85, signedDaysAgo: 80, signer: 'Mira Das', views: 2,
  },
  {
    quote: {
      title: 'Exhibition stand graphics', clientName: 'Tom Iyer', clientCompany: 'Brightwell Tools', validUntil: day(-15),
      items: items({ name: 'Stand graphics', description: 'Six panels, print ready.', quantity: 6, unit: 'panel', unitPrice: 7500 }),
    },
    sentDaysAgo: 35, declinedDaysAgo: 30, views: 1,
  },
]

export async function loadSamples(account: Account) {
  const db = await database()
  const existing = await quotes.selectSummaries(db, account.id, {})
  if (existing.some((quote) => quote.isSample)) throw conflict('Sample quotes are already loaded.')
  for (const sample of samples()) {
    const quote = await createQuote(account, sample.quote, 'owner', { isSample: true })
    const at = (daysAgo: number) => daysFromNow(-daysAgo)
    await db.transaction(async (tx) => {
      if (sample.sentDaysAgo === undefined) return
      await quotes.patchQuote(tx, quote.id, { status: 'sent', created_at: at(sample.sentDaysAgo + 1), sent_at: at(sample.sentDaysAgo), view_count: sample.views ?? 0, last_viewed_at: at(sample.sentDaysAgo - 0.5) })
      await tx.query('update quote_events set created_at = $2 where quote_id = $1', [quote.id, at(sample.sentDaysAgo + 1)])
      await quotes.insertEvent(tx, quote.id, 'published', 'owner', '', at(sample.sentDaysAgo))
      if (sample.question) {
        await quotes.insertMessage(tx, quote.id, 'client', sample.question)
        await quotes.insertEvent(tx, quote.id, 'asked', 'client', sample.question)
      }
      if (sample.signedDaysAgo !== undefined) {
        await quotes.patchQuote(tx, quote.id, {
          status: 'signed', closed_at: at(sample.signedDaysAgo), total_minor: toMinor(quote.total), signature_name: sample.signer,
          signature_ip: 'sample', signed_hash: sha256(`sample ${quote.id}`),
        })
        await quotes.insertEvent(tx, quote.id, 'signed', 'client', `${sample.signer} accepted this sample quote`, at(sample.signedDaysAgo))
      }
      if (sample.declinedDaysAgo !== undefined) {
        await quotes.patchQuote(tx, quote.id, { status: 'declined', closed_at: at(sample.declinedDaysAgo), decline_reason: 'We are skipping the show this year.' })
        await quotes.insertEvent(tx, quote.id, 'declined', 'client', 'We are skipping the show this year.', at(sample.declinedDaysAgo))
      }
    })
  }
}

export async function removeSamples(accountId: string) {
  return (await quotes.deleteSampleRows(await database(), accountId)).length
}
