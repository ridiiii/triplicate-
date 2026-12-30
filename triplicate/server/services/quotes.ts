import { computeTotals, formatMoney, toMinor } from '../../shared/money.js'
import { itemInput, type CreateQuoteInput, type ItemInput, type ListQuotesInput, type UpdateQuoteInput } from '../../shared/schemas.js'
import type { Account, Actor, PublicQuote, Quote, QuoteItem } from '../../shared/types.js'
import { config } from '../config.js'
import { database, type Queryable, type Row } from '../db/client.js'
import { newId, newToken, sha256 } from '../lib/crypto.js'
import { AppError, conflict, invalid, notFound } from '../lib/errors.js'
import { takeQuoteNumber } from '../models/accounts.js'
import * as quotes from '../models/quotes.js'

export type Editor = Extract<Actor, 'claude' | 'owner'>

const addDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
const sameItems = (a: ItemInput[], b: ItemInput[]) => {
  const strip = (items: ItemInput[]) => JSON.stringify(items.map((i) => [i.name, i.description, i.quantity, i.unit, i.unitPrice, i.optional, i.optional && i.selected]))
  return strip(a) === strip(b)
}

function rulesOf(row: Row) {
  return { discountPercent: row.discount_bps / 100, taxPercent: row.tax_bps / 100, depositPercent: row.deposit_bps / 100 }
}

async function assemble(db: Queryable, row: Row): Promise<Quote> {
  const [items, messages, events] = [
    await quotes.selectItems(db, row.id),
    await quotes.selectMessages(db, row.id),
    await quotes.selectEvents(db, row.id),
  ]
  const summary = quotes.toSummary(row)
  return {
    ...summary,
    clientEmail: row.client_email,
    intro: row.intro,
    terms: row.terms,
    taxLabel: row.tax_label,
    ...rulesOf(row),
    items,
    totals: computeTotals(items, rulesOf(row)),
    version: row.version,
    clientLink: row.status === 'draft' ? null : `${config.publicUrl}/q/${row.link_token}`,
    signature: row.signature_name
      ? { name: row.signature_name, signedAt: summary.closedAt!, ip: row.signature_ip ?? '', documentHash: row.signed_hash }
      : null,
    declineReason: row.decline_reason,
    messages,
    events,
  }
}

/** `ref` is a quote id or a number such as "Q-0007". */
async function loadRow(db: Queryable, accountId: string, ref: string, lock = false) {
  const numbered = /^q-?0*(\d{1,9})$/i.exec(ref.trim())
  const id = numbered ? await quotes.findIdByNumber(db, accountId, Number(numbered[1])) : ref
  const row = id ? await quotes.selectQuoteRow(db, { accountId, id }, lock) : null
  if (!row) throw notFound(`Quote ${ref}`)
  return row
}

function assertReadyForClient(q: { clientName: string; items: ItemInput[]; validUntil: string }) {
  if (!q.clientName) throw invalid('Add the client’s name before publishing.', { clientName: 'Needed before publishing' })
  if (q.items.length === 0) throw invalid('Add at least one price line before publishing.', { items: 'Add at least one price line' })
  if (q.validUntil < quotes.expiryCutoff()) throw invalid('The valid-until date has passed. Pick a later date.', { validUntil: 'This date has passed' })
}

const assertUnlocked = (row: Row) => {
  if (row.status === 'signed') throw conflict('This quote is signed, so it can no longer be changed. Duplicate it to start a new one.', 'signed')
}

export async function listQuotes(accountId: string, filter: ListQuotesInput) {
  return quotes.selectSummaries(await database(), accountId, filter)
}

export async function getQuote(accountId: string, ref: string) {
  const db = await database()
  return assemble(db, await loadRow(db, accountId, ref))
}

export async function createQuote(account: Account, input: CreateQuoteInput, actor: Editor, opts: { isSample?: boolean } = {}) {
  const db = await database()
  return db.transaction(async (tx) => {
    const id = newId()
    const items = input.items
    const rules = {
      discountPercent: input.discountPercent ?? 0,
      taxPercent: input.taxPercent ?? account.taxPercent,
      depositPercent: input.depositPercent ?? account.depositPercent,
    }
    await quotes.insertQuote(tx, {
      id,
      account_id: account.id,
      number: await takeQuoteNumber(tx, account.id),
      title: input.title,
      client_name: input.clientName ?? '',
      client_company: input.clientCompany ?? '',
      client_email: input.clientEmail ?? '',
      currency: input.currency ?? account.currency,
      intro: input.intro ?? '',
      terms: input.terms ?? account.terms,
      valid_until: input.validUntil ?? addDays(account.validDays),
      discount_bps: toMinor(rules.discountPercent),
      tax_label: input.taxLabel ?? account.taxLabel,
      tax_bps: toMinor(rules.taxPercent),
      deposit_bps: toMinor(rules.depositPercent),
      total_minor: toMinor(computeTotals(items, rules).total),
      link_token: newToken(18),
      created_by: actor,
      is_sample: opts.isSample ?? false,
    })
    await quotes.replaceItems(tx, id, items)
    await quotes.insertEvent(tx, id, 'created', actor)
    return assemble(tx, await loadRow(tx, account.id, id))
  })
}

const FIELD_LABELS: Record<keyof UpdateQuoteInput, string> = {
  title: 'title', clientName: 'client name', clientCompany: 'client company', clientEmail: 'client email', currency: 'currency',
  intro: 'opening note', terms: 'terms', validUntil: 'valid-until date', discountPercent: 'discount', taxLabel: 'tax name',
  taxPercent: 'tax rate', depositPercent: 'deposit', items: 'price lines',
}

export async function updateQuote(accountId: string, ref: string, patch: UpdateQuoteInput, actor: Editor, expectedVersion?: number) {
  const db = await database()
  return db.transaction(async (tx) => {
    const row = await loadRow(tx, accountId, ref, true)
    assertUnlocked(row)
    if (expectedVersion !== undefined && expectedVersion !== row.version) {
      throw conflict('This quote changed while you were editing it.', 'stale')
    }
    const before = await assemble(tx, row)
    const after = { ...before, ...patch }
    const changed = (Object.keys(patch) as (keyof UpdateQuoteInput)[]).filter((key) =>
      patch[key] === undefined ? false : key === 'items' ? !sameItems(before.items, patch.items!) : before[key] !== patch[key],
    )
    if (changed.length === 0) return before
    if (row.status === 'sent') assertReadyForClient(after)

    await quotes.patchQuote(
      tx,
      row.id,
      {
        title: after.title,
        client_name: after.clientName,
        client_company: after.clientCompany,
        client_email: after.clientEmail,
        currency: after.currency,
        intro: after.intro,
        terms: after.terms,
        valid_until: after.validUntil,
        discount_bps: toMinor(after.discountPercent),
        tax_label: after.taxLabel,
        tax_bps: toMinor(after.taxPercent),
        deposit_bps: toMinor(after.depositPercent),
        total_minor: toMinor(computeTotals(after.items, after).total),
      },
      { bumpVersion: true },
    )
    if (changed.includes('items')) await quotes.replaceItems(tx, row.id, after.items)
    await quotes.insertEvent(tx, row.id, 'edited', actor, `Changed ${changed.map((key) => FIELD_LABELS[key]).join(', ')}`)
    return assemble(tx, await loadRow(tx, accountId, row.id))
  })
}

export async function publishQuote(accountId: string, ref: string, actor: Editor) {
  const db = await database()
  return db.transaction(async (tx) => {
    const row = await loadRow(tx, accountId, ref, true)
    assertUnlocked(row)
    const quote = await assemble(tx, row)
    assertReadyForClient(quote)
    if (row.status === 'sent') return quote
    await quotes.patchQuote(tx, row.id, { status: 'sent', sent_at: new Date(), closed_at: null, decline_reason: '' })
    await quotes.insertEvent(tx, row.id, 'published', actor)
    return assemble(tx, await loadRow(tx, accountId, row.id))
  })
}

export async function withdrawQuote(accountId: string, ref: string, actor: Editor) {
  const db = await database()
  return db.transaction(async (tx) => {
    const row = await loadRow(tx, accountId, ref, true)
    assertUnlocked(row)
    if (row.status !== 'draft') {
      await quotes.patchQuote(tx, row.id, { status: 'draft', closed_at: null })
      await quotes.insertEvent(tx, row.id, 'withdrawn', actor)
    }
    return assemble(tx, await loadRow(tx, accountId, row.id))
  })
}

export async function duplicateQuote(account: Account, ref: string, actor: Editor) {
  const source = await getQuote(account.id, ref)
  const { title, clientName, clientCompany, clientEmail, currency, intro, terms, discountPercent, taxLabel, taxPercent, depositPercent } = source
  return createQuote(
    account,
    {
      title, clientName, clientCompany, clientEmail, currency: currency as Account['currency'], intro, terms,
      discountPercent, taxLabel, taxPercent, depositPercent, items: source.items.map((item) => itemInput.parse(item)),
    },
    actor,
  )
}

export async function deleteQuote(accountId: string, ref: string) {
  const db = await database()
  return db.transaction(async (tx) => {
    const row = await loadRow(tx, accountId, ref, true)
    if (row.status === 'signed' && !row.is_sample) {
      throw conflict('Signed quotes are kept as a record of the agreement and can’t be deleted.', 'signed')
    }
    await quotes.deleteQuoteRow(tx, row.id)
    return quotes.formatNumber(row.number)
  })
}

export async function replyToClient(accountId: string, ref: string, body: string, actor: Editor) {
  const db = await database()
  return db.transaction(async (tx) => {
    const row = await loadRow(tx, accountId, ref, true)
    if (row.status === 'draft') throw conflict('The client can’t see this quote yet. Publish it before replying.', 'not_published')
    await quotes.insertMessage(tx, row.id, 'owner', body)
    await quotes.insertEvent(tx, row.id, 'replied', actor)
    return assemble(tx, await loadRow(tx, accountId, row.id))
  })
}

/* ---------- What the client does through the link ---------- */

const toPublic = (q: Quote, row: Row): PublicQuote => ({
  number: q.number, title: q.title, clientName: q.clientName, clientCompany: q.clientCompany, status: q.status, currency: q.currency,
  validUntil: q.validUntil, intro: q.intro, terms: q.terms, discountPercent: q.discountPercent, taxLabel: q.taxLabel, taxPercent: q.taxPercent,
  depositPercent: q.depositPercent, items: q.items, totals: q.totals, version: q.version, messages: q.messages, sentAt: q.sentAt,
  business: { name: row.business_name, contactLine: row.contact_line },
  signature: q.signature && { name: q.signature.name, signedAt: q.signature.signedAt, documentHash: q.signature.documentHash },
})

async function loadPublic(db: Queryable, token: string, lock = false) {
  const row = await quotes.selectQuoteRow(db, { token }, lock)
  if (!row || row.status === 'draft') {
    throw new AppError(404, 'This quote isn’t available right now. Ask the business that sent it for a current link.', 'not_found')
  }
  const business = await db.query('select business_name, contact_line from accounts where id = $1', [row.account_id])
  return { ...row, ...business[0] } as Row
}

const publicView = async (db: Queryable, token: string) => {
  const row = await loadPublic(db, token)
  return toPublic(await assemble(db, row), row)
}

export async function getPublicQuote(token: string) {
  return publicView(await database(), token)
}

/** Opening your own link must not look like the client opened it. */
export async function recordClientView(token: string, viewerAccountId: string | null) {
  const db = await database()
  await db.transaction(async (tx) => {
    const row = await loadPublic(tx, token, true)
    if (row.status !== 'sent' || row.account_id === viewerAccountId) return
    const views = await quotes.recordView(tx, row.id)
    if (views === 1) await quotes.insertEvent(tx, row.id, 'viewed', 'client')
  })
}

export async function askQuestion(token: string, body: string) {
  const db = await database()
  return db.transaction(async (tx) => {
    const row = await loadPublic(tx, token, true)
    await quotes.insertMessage(tx, row.id, 'client', body)
    await quotes.insertEvent(tx, row.id, 'asked', 'client', body.length > 140 ? `${body.slice(0, 139)}…` : body)
    return publicView(tx, token)
  })
}

function assertOpen(row: Row) {
  const status = quotes.effectiveStatus(row.status, row.valid_until)
  if (status === 'signed') throw conflict('This quote has already been signed.', 'signed')
  if (status === 'declined') throw conflict('This quote was declined. Ask for a new one if you changed your mind.', 'declined')
  if (status === 'expired') throw conflict('This quote has expired. Ask for an updated one.', 'expired')
}

export async function signQuote(
  token: string,
  input: { name: string; selectedItemIds: string[]; version: number },
  from: { ip: string; userAgent: string },
) {
  const db = await database()
  return db.transaction(async (tx) => {
    const row = await loadPublic(tx, token, true)
    assertOpen(row)
    if (row.version !== input.version) {
      throw conflict('This quote was updated while you had it open. Check the new version, then sign.', 'stale')
    }
    const chosen = new Set(input.selectedItemIds)
    const items: QuoteItem[] = (await quotes.selectItems(tx, row.id)).map((item) => ({ ...item, selected: item.optional && chosen.has(item.id) }))
    if ([...chosen].some((id) => !items.some((item) => item.id === id && item.optional))) throw invalid('One of the chosen options is not part of this quote.')

    const totals = computeTotals(items, rulesOf(row))
    const signedAt = new Date()
    const document = JSON.stringify({
      number: quotes.formatNumber(row.number), version: row.version, business: row.business_name, title: row.title,
      client: { name: row.client_name, company: row.client_company }, currency: row.currency, intro: row.intro, terms: row.terms,
      items: items.map(({ name, description, quantity, unit, unitPrice, optional, selected, lineTotal }) => ({ name, description, quantity, unit, unitPrice, optional, selected, lineTotal })),
      ...rulesOf(row), taxLabel: row.tax_label, totals, signature: { name: input.name, signedAt: signedAt.toISOString() },
    })
    await quotes.setSelectedItems(tx, row.id, [...chosen])
    await quotes.patchQuote(tx, row.id, {
      status: 'signed', closed_at: signedAt, total_minor: toMinor(totals.total), signature_name: input.name,
      signature_ip: from.ip, signature_agent: from.userAgent.slice(0, 400), signed_document: document, signed_hash: sha256(document),
    })
    await quotes.insertEvent(tx, row.id, 'signed', 'client', `${input.name} accepted ${formatMoney(totals.total, row.currency)}`)
    return publicView(tx, token)
  })
}

export async function declineQuote(token: string, reason: string) {
  const db = await database()
  return db.transaction(async (tx) => {
    const row = await loadPublic(tx, token, true)
    assertOpen(row)
    await quotes.patchQuote(tx, row.id, { status: 'declined', closed_at: new Date(), decline_reason: reason })
    await quotes.insertEvent(tx, row.id, 'declined', 'client', reason)
    return publicView(tx, token)
  })
}
