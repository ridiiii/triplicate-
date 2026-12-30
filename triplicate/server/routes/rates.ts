import { Router } from 'express'
import { rateInput } from '../../shared/schemas.js'
import { newId } from '../lib/crypto.js'
import { notFound } from '../lib/errors.js'
import { accountOf, param, parse, requireAccount } from '../lib/http.js'
import * as rates from '../models/rates.js'

export const rateRoutes = Router()
rateRoutes.use(requireAccount)

rateRoutes.get('/', async (_req, res) => void res.json(await rates.listRates(accountOf(res).id)))
rateRoutes.post('/', async (req, res) => void res.status(201).json(await rates.insertRate(newId(), accountOf(res).id, parse(rateInput, req.body))))
rateRoutes.put('/:id', async (req, res) => {
  const rate = await rates.updateRate(param(req, 'id'), accountOf(res).id, parse(rateInput, req.body))
  if (!rate) throw notFound('That service')
  res.json(rate)
})
rateRoutes.delete('/:id', async (req, res) => {
  if (!(await rates.deleteRate(param(req, 'id'), accountOf(res).id))) throw notFound('That service')
  res.status(204).end()
})
