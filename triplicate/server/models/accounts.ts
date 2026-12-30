import { toMajor, toMinor } from '../../shared/money.js'
import type { BusinessInput } from '../../shared/schemas.js'
import type { Account } from '../../shared/types.js'
import { database, type Queryable, type Row } from '../db/client.js'

const toAccount = (row: Row): Account => ({
  id: row.id,
  email: row.email,
  businessName: row.business_name,
  contactLine: row.contact_line,
  currency: row.currency,
  taxLabel: row.tax_label,
  taxPercent: toMajor(row.tax_bps),
  depositPercent: toMajor(row.deposit_bps),
  validDays: row.valid_days,
  terms: row.terms,
})

export async function insertAccount(a: { id: string; email: string; passwordHash: string; businessName: string; terms: string }) {
  const db = await database()
  const rows = await db.query(
    `insert into accounts (id, email, password_hash, business_name, contact_line, terms)
     values ($1, $2, $3, $4, $2, $5) on conflict (email) do nothing returning *`,
    [a.id, a.email, a.passwordHash, a.businessName, a.terms],
  )
  return rows[0] ? toAccount(rows[0]) : null
}

export async function findCredentials(email: string) {
  const rows = await (await database()).query('select id, password_hash from accounts where email = $1', [email])
  return rows[0] ? { id: rows[0].id as string, passwordHash: rows[0].password_hash as string } : null
}

export async function findAccount(id: string) {
  const rows = await (await database()).query('select * from accounts where id = $1', [id])
  return rows[0] ? toAccount(rows[0]) : null
}

export async function updateBusiness(id: string, b: BusinessInput) {
  const rows = await (await database()).query(
    `update accounts set business_name=$2, contact_line=$3, currency=$4, tax_label=$5, tax_bps=$6, deposit_bps=$7, valid_days=$8, terms=$9
     where id=$1 returning *`,
    [id, b.businessName, b.contactLine, b.currency, b.taxLabel, toMinor(b.taxPercent), toMinor(b.depositPercent), b.validDays, b.terms],
  )
  return toAccount(rows[0]!)
}

export async function takeQuoteNumber(tx: Queryable, accountId: string): Promise<number> {
  const rows = await tx.query('update accounts set next_quote_number = next_quote_number + 1 where id = $1 returning next_quote_number - 1 as number', [accountId])
  return rows[0]!.number
}

export async function insertSession(tokenHash: string, accountId: string, expiresAt: Date) {
  const db = await database()
  await db.query('delete from sessions where expires_at < now()')
  await db.query('insert into sessions (token_hash, account_id, expires_at) values ($1, $2, $3)', [tokenHash, accountId, expiresAt])
}

export async function findSessionAccount(tokenHash: string) {
  const rows = await (await database()).query(
    'select a.* from sessions s join accounts a on a.id = s.account_id where s.token_hash = $1 and s.expires_at > now()',
    [tokenHash],
  )
  return rows[0] ? toAccount(rows[0]) : null
}

export async function deleteSession(tokenHash: string) {
  await (await database()).query('delete from sessions where token_hash = $1', [tokenHash])
}
