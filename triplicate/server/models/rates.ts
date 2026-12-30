import { toMajor, toMinor } from '../../shared/money.js'
import type { RateInput } from '../../shared/schemas.js'
import type { Rate } from '../../shared/types.js'
import { database, type Row } from '../db/client.js'

const toRate = (row: Row): Rate => ({
  id: row.id, name: row.name, description: row.description, unit: row.unit, unitPrice: toMajor(row.unit_price_minor),
})

export async function listRates(accountId: string) {
  return (await (await database()).query('select * from rates where account_id = $1 order by lower(name)', [accountId])).map(toRate)
}

export async function insertRate(id: string, accountId: string, r: RateInput) {
  const rows = await (await database()).query(
    'insert into rates (id, account_id, name, description, unit, unit_price_minor) values ($1,$2,$3,$4,$5,$6) returning *',
    [id, accountId, r.name, r.description, r.unit, toMinor(r.unitPrice)],
  )
  return toRate(rows[0]!)
}

export async function updateRate(id: string, accountId: string, r: RateInput) {
  const rows = await (await database()).query(
    'update rates set name=$3, description=$4, unit=$5, unit_price_minor=$6 where id=$1 and account_id=$2 returning *',
    [id, accountId, r.name, r.description, r.unit, toMinor(r.unitPrice)],
  )
  return rows[0] ? toRate(rows[0]) : null
}

export async function deleteRate(id: string, accountId: string) {
  return (await (await database()).query('delete from rates where id=$1 and account_id=$2 returning id', [id, accountId])).length > 0
}
