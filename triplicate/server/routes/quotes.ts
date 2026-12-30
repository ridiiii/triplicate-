import { Router } from 'express'
import { z } from 'zod'
import { createQuoteInput, listQuotesInput, messageInput, updateQuoteInput } from '../../shared/schemas.js'
import { accountOf, param, parse, requireAccount } from '../lib/http.js'
import * as quotes from '../services/quotes.js'

export const quoteRoutes = Router()
quoteRoutes.use(requireAccount)

quoteRoutes.get('/', async (req, res) => void res.json(await quotes.listQuotes(accountOf(res).id, parse(listQuotesInput, req.query))))
quoteRoutes.post('/', async (req, res) => void res.status(201).json(await quotes.createQuote(accountOf(res), parse(createQuoteInput, req.body), 'owner')))
quoteRoutes.get('/:id', async (req, res) => void res.json(await quotes.getQuote(accountOf(res).id, param(req, 'id'))))
quoteRoutes.patch('/:id', async (req, res) => {
  const { version, ...patch } = parse(updateQuoteInput.extend({ version: z.number().int() }), req.body)
  res.json(await quotes.updateQuote(accountOf(res).id, param(req, 'id'), patch, 'owner', version))
})
quoteRoutes.delete('/:id', async (req, res) => {
  await quotes.deleteQuote(accountOf(res).id, param(req, 'id'))
  res.status(204).end()
})
quoteRoutes.post('/:id/publish', async (req, res) => void res.json(await quotes.publishQuote(accountOf(res).id, param(req, 'id'), 'owner')))
quoteRoutes.post('/:id/withdraw', async (req, res) => void res.json(await quotes.withdrawQuote(accountOf(res).id, param(req, 'id'), 'owner')))
quoteRoutes.post('/:id/duplicate', async (req, res) => void res.status(201).json(await quotes.duplicateQuote(accountOf(res), param(req, 'id'), 'owner')))
quoteRoutes.post('/:id/messages', async (req, res) => {
  res.status(201).json(await quotes.replyToClient(accountOf(res).id, param(req, 'id'), parse(messageInput, req.body).body, 'owner'))
})
