import type { Connection } from '../../shared/types.js'
import { database } from '../db/client.js'

export interface OAuthClient { id: string; name: string; redirectUris: string[] }

export async function insertClient(c: OAuthClient) {
  await (await database()).query('insert into oauth_clients (id, name, redirect_uris) values ($1,$2,$3::jsonb)', [c.id, c.name, JSON.stringify(c.redirectUris)])
}

export async function findClient(id: string): Promise<OAuthClient | null> {
  const rows = await (await database()).query('select * from oauth_clients where id = $1', [id])
  return rows[0] ? { id: rows[0].id, name: rows[0].name, redirectUris: rows[0].redirect_uris } : null
}

export async function insertCode(c: { codeHash: string; clientId: string; accountId: string; redirectUri: string; codeChallenge: string; expiresAt: Date }) {
  await (await database()).query(
    'insert into oauth_codes (code_hash, client_id, account_id, redirect_uri, code_challenge, expires_at) values ($1,$2,$3,$4,$5,$6)',
    [c.codeHash, c.clientId, c.accountId, c.redirectUri, c.codeChallenge, c.expiresAt],
  )
}

/** Deleting on read makes every code single-use, even when two requests race. */
export async function consumeCode(codeHash: string) {
  const rows = await (await database()).query('delete from oauth_codes where code_hash = $1 returning *', [codeHash])
  const row = rows[0]
  return row
    ? { clientId: row.client_id as string, accountId: row.account_id as string, redirectUri: row.redirect_uri as string, codeChallenge: row.code_challenge as string, expiresAt: new Date(row.expires_at) }
    : null
}

export interface TokenSet { accessHash: string; accessExpiresAt: Date; refreshHash: string; refreshExpiresAt: Date }

export async function insertGrant(id: string, clientId: string, accountId: string, t: TokenSet) {
  await (await database()).query(
    `insert into oauth_grants (id, client_id, account_id, access_hash, access_expires_at, refresh_hash, refresh_expires_at) values ($1,$2,$3,$4,$5,$6,$7)`,
    [id, clientId, accountId, t.accessHash, t.accessExpiresAt, t.refreshHash, t.refreshExpiresAt],
  )
}

/** Swaps both tokens in one statement, so an old refresh token can never be used twice. */
export async function rotateGrant(oldRefreshHash: string, clientId: string, t: TokenSet) {
  const rows = await (await database()).query(
    `update oauth_grants set access_hash=$3, access_expires_at=$4, refresh_hash=$5, refresh_expires_at=$6
     where refresh_hash=$1 and client_id=$2 and refresh_expires_at > now() returning id`,
    [oldRefreshHash, clientId, t.accessHash, t.accessExpiresAt, t.refreshHash, t.refreshExpiresAt],
  )
  return rows.length > 0
}

export async function useAccessToken(accessHash: string) {
  const rows = await (await database()).query(
    'update oauth_grants set last_used_at = now() where access_hash = $1 and access_expires_at > now() returning client_id, account_id, access_expires_at',
    [accessHash],
  )
  const row = rows[0]
  return row ? { clientId: row.client_id as string, accountId: row.account_id as string, expiresAt: new Date(row.access_expires_at) } : null
}

export async function listConnections(accountId: string): Promise<Connection[]> {
  const rows = await (await database()).query(
    `select g.id, c.name, g.created_at, g.last_used_at from oauth_grants g join oauth_clients c on c.id = g.client_id
     where g.account_id = $1 and g.refresh_expires_at > now() order by g.created_at desc`,
    [accountId],
  )
  return rows.map((r) => ({ id: r.id, clientName: r.name, createdAt: new Date(r.created_at).toISOString(), lastUsedAt: r.last_used_at ? new Date(r.last_used_at).toISOString() : null }))
}

export async function deleteConnection(accountId: string, id: string) {
  return (await (await database()).query('delete from oauth_grants where id=$1 and account_id=$2 returning id', [id, accountId])).length > 0
}
