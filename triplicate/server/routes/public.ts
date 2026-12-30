import { Router } from 'express'
import { declineInput, messageInput, signInput } from '../../shared/schemas.js'
import { currentAccount, param, parse, rateLimit } from '../lib/http.js'
import * as quotes from '../services/quotes.js'

/** Used by the client's page. The unguessable link token is the only credential. */
export const publicRoutes = Router()
const writes = rateLimit('client-write', 30, 900)

publicRoutes.get('/:token', async (req, res) => void res.json(await quotes.getPublicQuote(param(req, 'token'))))
publicRoutes.post('/:token/view', async (req, res) => {
  await quotes.recordClientView(param(req, 'token'), (await currentAccount(req))?.id ?? null)
  res.status(204).end()
})
publicRoutes.post('/:token/messages', writes, async (req, res) => {
  res.status(201).json(await quotes.askQuestion(param(req, 'token'), parse(messageInput, req.body).body))
})
publicRoutes.post('/:token/sign', writes, async (req, res) => {
  const input = parse(signInput, req.body)
  res.json(await quotes.signQuote(param(req, 'token'), input, { ip: req.ip ?? '', userAgent: req.headers['user-agent'] ?? '' }))
})
publicRoutes.post('/:token/decline', writes, async (req, res) => {
  res.json(await quotes.declineQuote(param(req, 'token'), parse(declineInput, req.body).reason))
})
