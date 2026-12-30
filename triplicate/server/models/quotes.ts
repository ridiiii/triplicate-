import { toMajor, toMinor } from '../../shared/money.js'
import type { ItemInput, QuoteStatus } from '../../shared/schemas.js'
import type { Actor, QuoteEvent, QuoteItem, QuoteMessage, QuoteSummary } from '../../shared/types.js'
import { lineTotal } from '../../shared/money.js'
import type { Queryable, Row } from '../db/client.js'
import { newId } from '../lib/crypto.js'

/** SQL for quotes and everything that hangs off them. No business rules here; those are in services/quotes.ts. */

const iso = (value: Date | string | null) => (value ? new Date(value).toISOString() : null)

/** A quote stays open until its last day has ended in every time zone. */
export const expiryCutoff = () => new Date(Date.now() - 12 * 3600_000).toISOString().slice(0, 10)

export const effectiveStatus = (status: string, validUntil: string): QuoteStatus =>
  status === 'sent' && validUntil < expiryCutoff() ? 'expired' : (status as QuoteStatus)

export const formatNumber = (n: number) => `Q-${String(n).padStart(4, '0')}`

export const toSummary = (row: Row): QuoteSummary => ({
  id: row.id,
  number: formatNumber(row.number),
  title: row.title,
  clientName: row.client_name,
  clientCompany: row.client_company,
  status: effectiveStatus(row.status, row.valid_until),
  currency: row.currency,
  total: toMajor(row.total_minor),
  validUntil: row.valid_until,
  createdBy: row.created_by,
  isSample: row.is_sample,
  viewCount: row.view_count,
  lastViewedAt: iso(row.last_viewed_at),
  unansweredMessage: row.last_author === 'client',
  createdAt: iso(row.created_at)!,
  updatedAt: iso(row.updated_at)!,
  sentAt: iso(row.sent_at),
  closedAt: iso(row.closed_at),
})

const toItem = (row: Row): QuoteItem => {
  const item = {
    id: row.id as string,
    name: row.name as string,
    description: row.description as string,
    quantity: toMajor(row.quantity_hundredths),
    unit: row.unit as string,
    unitPrice: toMajor(row.unit_price_minor),
    optional: row.optional as boolean,
    selected: row.selected as boolean,
  }
  return { ...item, lineTotal: lineTotal(item) }
}

const toMessage = (row: Row): QuoteMessage => ({ id: row.id, author: row.author, body: row.body, createdAt: iso(row.created_at)! })
const toEvent = (row: Row): QuoteEvent => ({ id: row.id, type: row.type, actor: row.actor, detail: row.detail, createdAt: iso(row.created_at)! })

const withLastAuthor = `q.*, (select m.author from quote_messages m where m.quote_id = q.id order by m.created_at desc, m.id limit 1) as last_author`

export async function selectSummaries(db: Queryable, accountId: string, filter: { status?: QuoteStatus; search?: string }) {
  const where = ['q.account_id = $1']
  const params: unknown[] = [accountId]
  if (filter.status) {
    if (filter.status === 'sent' || filter.status === 'expired') {
      params.push(expiryCutoff())
      where.push(`q.status = 'sent' and q.valid_until ${filter.status === 'sent' ? '>=' : '<'} $${params.length}`)
    } else {
      params.push(filter.status)
      where.push(`q.status = $${params.length}`)
    }
  }
  if (filter.search) {
    params.push(`%${filter.search.replace(/[\\%_]/g, '\\$&')}%`)
    const p = `$${params.length}`
    where.push(`(q.title ilike ${p} or q.client_name ilike ${p} or q.client_company ilike ${p} or 'Q-' || lpad(q.number::text, 4, '0') ilike ${p})`)
  }
  const rows = await db.query(`select ${withLastAuthor} from quotes q where ${where.join(' and ')} order by q.updated_at desc, q.number desc limit 500`, params)
  return rows.map(toSummary)
}

export async function selectQuoteRow(db: Queryable, by: { accountId: string; id: string } | { token: string }, lock = false) {
  const suffix = lock ? ' for update of q' : ''
  const rows =
    'token' in by
      ? await db.query(`select ${withLastAuthor} from quotes q where q.link_token = $1${suffix}`, [by.token])
      : await db.query(`select ${withLastAuthor} from quotes q where q.id = $1 and q.account_id = $2${suffix}`, [by.id, by.accountId])
  return rows[0] ?? null
}

/** Lets Claude and people refer to a quote as "Q-0007" as well as by its id. */
export async function findIdByNumber(db: Queryable, accountId: string, number: number): Promise<string | null> {
  const rows = await db.query('select id from quotes where account_id = $1 and number = $2', [accountId, number])
  return rows[0]?.id ?? null
}

export const selectItems = async (db: Queryable, quoteId: string) =>
  (await db.query('select * from quote_items where quote_id = $1 order by position', [quoteId])).map(toItem)
export const selectMessages = async (db: Queryable, quoteId: string) =>
  (await db.query('select * from quote_messages where quote_id = $1 order by created_at, id', [quoteId])).map(toMessage)
export const selectEvents = async (db: Queryable, quoteId: string) =>
  (await db.query('select * from quote_events where quote_id = $1 order by created_at desc, id limit 100', [quoteId])).map(toEvent)

export interface QuoteColumns {
  title: string; client_name: string; client_company: string; client_email: string; currency: string; intro: string; terms: string
  valid_until: string; discount_bps: number; tax_label: string; tax_bps: number; deposit_bps: number; total_minor: number
}

export async function insertQuote(
  db: Queryable,
  q: QuoteColumns & { id: string; account_id: string; number: number; link_token: string; created_by: string; is_sample: boolean },
) {
  const columns = Object.keys(q)
  await db.query(
    `insert into quotes (${columns.join(', ')}) values (${columns.map((_, i) => `$${i + 1}`).join(', ')})`,
    Object.values(q),
  )
}

/** `set` keys come from code, never from user input. */
export async function patchQuote(db: Queryable, id: string, set: Record<string, unknown>, opts: { bumpVersion?: boolean } = {}) {
  const keys = Object.keys(set)
  const assignments = keys.map((key, i) => `${key} = $${i + 2}`)
  if (opts.bumpVersion) assignments.push('version = version + 1')
  assignments.push('updated_at = now()')
  await db.query(`update quotes set ${assignments.join(', ')} where id = $1`, [id, ...Object.values(set)])
}

export async function replaceItems(db: Queryable, quoteId: string, items: ItemInput[]) {
  await db.query('delete from quote_items where quote_id = $1', [quoteId])
  for (const [position, item] of items.entries()) {
    await db.query(
      `insert into quote_items (id, quote_id, position, name, description, quantity_hundredths, unit, unit_price_minor, optional, selected)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [newId(), quoteId, position, item.name, item.description, toMinor(item.quantity), item.unit, toMinor(item.unitPrice), item.optional, item.optional && item.selected],
    )
  }
}

export async function setSelectedItems(db: Queryable, quoteId: string, selected: string[]) {
  await db.query('update quote_items set selected = (id = any($2::text[])) where quote_id = $1 and optional', [quoteId, selected])
}

export async function recordView(db: Queryable, id: string) {
  const rows = await db.query('update quotes set view_count = view_count + 1, last_viewed_at = now() where id = $1 returning view_count', [id])
  return rows[0]!.view_count as number
}

export async function insertMessage(db: Queryable, quoteId: string, author: 'client' | 'owner', body: string) {
  await db.query('insert into quote_messages (id, quote_id, author, body) values ($1,$2,$3,$4)', [newId(), quoteId, author, body])
}

export async function insertEvent(db: Queryable, quoteId: string, type: string, actor: Actor, detail = '', at?: Date) {
  await db.query('insert into quote_events (id, quote_id, type, actor, detail, created_at) values ($1,$2,$3,$4,$5,coalesce($6::timestamptz, clock_timestamp()))', [
    newId(), quoteId, type, actor, detail, at?.toISOString() ?? null,
  ])
}

export const deleteQuoteRow = (db: Queryable, id: string) => db.query('delete from quotes where id = $1', [id])
export const deleteSampleRows = (db: Queryable, accountId: string) =>
  db.query('delete from quotes where account_id = $1 and is_sample returning id', [accountId])

export async function selectPipelineRows(db: Queryable, accountId: string) {
  return db.query<{ currency: string; status: string; count: number; value: number }>(
    `select currency, case when status = 'sent' and valid_until < $2 then 'expired' else status end as status,
            count(*)::int as count, sum(total_minor)::bigint as value
     from quotes where account_id = $1 group by 1, 2`,
    [accountId, expiryCutoff()],
  )
}

export async function selectSignedByMonth(db: Queryable, accountId: string, currency: string) {
  return db.query<{ month: string; count: number; value: number }>(
    `select to_char(closed_at at time zone 'UTC', 'YYYY-MM') as month, count(*)::int as count, sum(total_minor)::bigint as value
     from quotes where account_id = $1 and currency = $2 and status = 'signed' and closed_at > now() - interval '7 months' group by 1`,
    [accountId, currency],
  )
}

export async function selectSigningFacts(db: Queryable, accountId: string) {
  const rows = await db.query(
    `select percentile_cont(0.5) within group (order by extract(epoch from (closed_at - sent_at)) / 86400)
              filter (where status = 'signed') as median_days,
            count(*) filter (where is_sample)::int as samples
     from quotes where account_id = $1`,
    [accountId],
  )
  return { medianDays: rows[0]!.median_days === null ? null : Number(rows[0]!.median_days), samples: rows[0]!.samples as number }
}

export async function selectRecentActivity(db: Queryable, accountId: string) {
  const rows = await db.query(
    `select e.*, q.number, q.client_name, q.client_company, q.title from quote_events e join quotes q on q.id = e.quote_id
     where q.account_id = $1 order by e.created_at desc, e.id limit 12`,
    [accountId],
  )
  return rows.map((row) => ({
    ...toEvent(row),
    quoteId: row.quote_id as string,
    quoteNumber: formatNumber(row.number),
    clientLabel: (row.client_company || row.client_name || row.title) as string,
  }))
}
