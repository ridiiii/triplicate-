import { config } from '../config.js'
import { newId, newToken, sha256, sha256Base64Url } from '../lib/crypto.js'
import * as store from '../models/oauth.js'

/**
 * A small OAuth 2.1 authorization server: public clients, dynamic registration, PKCE (S256),
 * single-use codes and rotating refresh tokens. Only hashes of tokens are stored.
 */
export const SCOPE = 'quotes'
const CODE_SECONDS = 120
const ACCESS_SECONDS = 3600
const REFRESH_DAYS = 60

export class OAuthProblem extends Error {
  constructor(readonly error: string, message: string, readonly status = 400) {
    super(message)
  }
}

const isLoopback = (url: URL) => url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)

function parseRedirect(value: string) {
  const url = URL.canParse(value) ? new URL(value) : null
  if (!url || url.hash || !(url.protocol === 'https:' || isLoopback(url))) {
    throw new OAuthProblem('invalid_redirect_uri', 'Redirect URIs must use https, or http on localhost.')
  }
  return url
}

/** Exact match, except that loopback redirects may use any port (RFC 8252). */
function redirectAllowed(registered: string[], requested: string) {
  if (registered.includes(requested)) return true
  const wanted = URL.canParse(requested) ? new URL(requested) : null
  if (!wanted || !isLoopback(wanted)) return false
  return registered.some((entry) => {
    const known = new URL(entry)
    return isLoopback(known) && known.hostname === wanted.hostname && known.pathname === wanted.pathname && known.search === wanted.search
  })
}

export async function registerClient(input: { client_name?: string; redirect_uris: string[] }) {
  input.redirect_uris.forEach(parseRedirect)
  const client = { id: newId(), name: input.client_name?.trim().slice(0, 80) || 'Unnamed app', redirectUris: input.redirect_uris }
  await store.insertClient(client)
  return client
}

export interface AuthorizeParams {
  client_id: string
  redirect_uri: string
  response_type: string
  code_challenge: string
  code_challenge_method: string
  state?: string
  resource?: string
}

/** Throws unless the client and its redirect address are known. Nothing may be redirected before this passes. */
export async function checkAuthorizeRequest(p: AuthorizeParams) {
  const client = p.client_id ? await store.findClient(p.client_id) : null
  if (!client) throw new OAuthProblem('invalid_client', 'This app isn’t registered here. Remove the connector in Claude and add it again.')
  if (!redirectAllowed(client.redirectUris, p.redirect_uri)) throw new OAuthProblem('invalid_request', 'The return address doesn’t match the one this app registered.')
  if (p.response_type !== 'code') throw new OAuthProblem('unsupported_response_type', 'Only the code response type is supported.')
  if (p.code_challenge_method !== 'S256' || !/^[\w-]{43,128}$/.test(p.code_challenge)) throw new OAuthProblem('invalid_request', 'PKCE with S256 is required.')
  assertResource(p.resource)
  return client
}

function assertResource(resource?: string) {
  if (resource && resource.replace(/\/$/, '') !== config.mcpUrl) throw new OAuthProblem('invalid_target', `Tokens are only issued for ${config.mcpUrl}.`)
}

function callbackUrl(p: AuthorizeParams, result: Record<string, string>) {
  const url = new URL(p.redirect_uri)
  for (const [key, value] of Object.entries({ ...result, ...(p.state ? { state: p.state } : {}), iss: config.publicUrl })) url.searchParams.set(key, value)
  return url.href
}

export async function approve(p: AuthorizeParams, accountId: string) {
  const client = await checkAuthorizeRequest(p)
  const code = newToken()
  await store.insertCode({
    codeHash: sha256(code), clientId: client.id, accountId, redirectUri: p.redirect_uri, codeChallenge: p.code_challenge,
    expiresAt: new Date(Date.now() + CODE_SECONDS * 1000),
  })
  return callbackUrl(p, { code })
}

export async function deny(p: AuthorizeParams) {
  await checkAuthorizeRequest(p)
  return callbackUrl(p, { error: 'access_denied' })
}

function mintTokens() {
  const access = newToken()
  const refresh = newToken()
  const now = Date.now()
  return {
    stored: {
      accessHash: sha256(access), accessExpiresAt: new Date(now + ACCESS_SECONDS * 1000),
      refreshHash: sha256(refresh), refreshExpiresAt: new Date(now + REFRESH_DAYS * 86_400_000),
    },
    response: { access_token: access, token_type: 'Bearer', expires_in: ACCESS_SECONDS, refresh_token: refresh, scope: SCOPE },
  }
}

export async function exchangeToken(body: Record<string, string | undefined>) {
  assertResource(body.resource)
  const tokens = mintTokens()
  if (body.grant_type === 'authorization_code') {
    const code = body.code ? await store.consumeCode(sha256(body.code)) : null
    const valid =
      code && code.expiresAt > new Date() && code.clientId === body.client_id && code.redirectUri === body.redirect_uri &&
      body.code_verifier && sha256Base64Url(body.code_verifier) === code.codeChallenge
    if (!valid) throw new OAuthProblem('invalid_grant', 'The authorization code is wrong, used or expired.')
    await store.insertGrant(newId(), code.clientId, code.accountId, tokens.stored)
    return tokens.response
  }
  if (body.grant_type === 'refresh_token') {
    const ok = body.refresh_token && body.client_id && (await store.rotateGrant(sha256(body.refresh_token), body.client_id, tokens.stored))
    if (!ok) throw new OAuthProblem('invalid_grant', 'The refresh token is wrong, used or expired.')
    return tokens.response
  }
  throw new OAuthProblem('unsupported_grant_type', 'Use authorization_code or refresh_token.')
}

export const verifyAccessToken = (token: string) => store.useAccessToken(sha256(token))
