import express, { Router, type ErrorRequestHandler, type RequestHandler } from 'express'
import { z } from 'zod'
import { accountOf, parse, rateLimit, requireAccount } from '../lib/http.js'
import { AppError } from '../lib/errors.js'
import * as oauth from '../services/oauth.js'

const text = z.string().max(2000)
const authorizeParams = z.object({
  client_id: text.default(''), redirect_uri: text.default(''), response_type: text.default(''),
  code_challenge: text.default(''), code_challenge_method: text.default(''), state: text.optional(), resource: text.optional(),
})

const openCors: RequestHandler = (req, res, next) => {
  res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, mcp-protocol-version', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store' })
  if (req.method === 'OPTIONS') return void res.status(204).end()
  next()
}

/** Endpoints that Claude itself calls, mounted at /oauth. */
export const oauthProtocolRoutes = Router()

oauthProtocolRoutes.all('/register', openCors)
oauthProtocolRoutes.post('/register', rateLimit('oauth-register', 200, 3600), async (req, res) => {
  const input = z.object({ client_name: z.string().optional(), redirect_uris: z.array(text).min(1).max(10) }).safeParse(req.body)
  if (!input.success) throw new oauth.OAuthProblem('invalid_client_metadata', 'redirect_uris is required.')
  const client = await oauth.registerClient(input.data)
  res.status(201).json({
    client_id: client.id, client_name: client.name, redirect_uris: client.redirectUris, client_id_issued_at: Math.floor(Date.now() / 1000),
    token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], scope: oauth.SCOPE,
  })
})

/** The browser lands here from Claude; the consent screen is a page of the web app. */
oauthProtocolRoutes.get('/authorize', (req, res) => {
  const query = req.originalUrl.split('?')[1] ?? ''
  res.redirect(302, `/approve?${query}`)
})

oauthProtocolRoutes.all('/token', openCors)
oauthProtocolRoutes.post('/token', express.urlencoded({ extended: false }), async (req, res) => {
  const body = z.record(z.string(), z.string()).safeParse(req.body ?? {})
  if (!body.success) throw new oauth.OAuthProblem('invalid_request', 'Send form-encoded parameters once each.')
  res.json(await oauth.exchangeToken(body.data))
})

const protocolErrors: ErrorRequestHandler = (error, _req, res, next) => {
  if (error instanceof oauth.OAuthProblem) return void res.status(error.status).json({ error: error.error, error_description: error.message })
  next(error)
}
oauthProtocolRoutes.use(protocolErrors)

/** Endpoints behind the consent screen, mounted at /api/oauth. */
export const consentRoutes = Router()

const asAppError = async <T>(work: Promise<T>) =>
  work.catch((error) => {
    throw error instanceof oauth.OAuthProblem ? new AppError(error.status, error.message, error.error) : error
  })

consentRoutes.get('/request', async (req, res) => {
  const params = parse(authorizeParams, req.query)
  const client = await asAppError(oauth.checkAuthorizeRequest(params))
  const host = new URL(params.redirect_uri).hostname
  res.json({ clientName: client.name, returnsTo: host, isLocal: ['localhost', '127.0.0.1', '[::1]'].includes(host) })
})
consentRoutes.post('/decision', requireAccount, async (req, res) => {
  const { allow, ...params } = parse(authorizeParams.extend({ allow: z.boolean() }), req.body)
  res.json({ redirectTo: await asAppError(allow ? oauth.approve(params, accountOf(res).id) : oauth.deny(params)) })
})
