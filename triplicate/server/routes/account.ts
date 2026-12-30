import { Router } from 'express'
import { businessInput, loginInput, signupInput } from '../../shared/schemas.js'
import { accountOf, clearSessionCookie, currentAccount, param, parse, rateLimit, requireAccount, sessionToken, setSessionCookie } from '../lib/http.js'
import { notFound } from '../lib/errors.js'
import { updateBusiness } from '../models/accounts.js'
import { deleteConnection, listConnections } from '../models/oauth.js'
import { logIn, logOut, signUp } from '../services/auth.js'
import { getDashboard } from '../services/dashboard.js'
import { loadSamples, removeSamples } from '../services/samples.js'

export const accountRoutes = Router()

accountRoutes.post('/signup', rateLimit('signup', 20, 3600), async (req, res) => {
  const { account, token } = await signUp(parse(signupInput, req.body))
  setSessionCookie(res, token)
  res.status(201).json(account)
})
accountRoutes.post('/login', rateLimit('login', 20, 900), async (req, res) => {
  const { account, token } = await logIn(parse(loginInput, req.body))
  setSessionCookie(res, token)
  res.json(account)
})
accountRoutes.post('/logout', async (req, res) => {
  const token = sessionToken(req)
  if (token) await logOut(token)
  clearSessionCookie(res)
  res.status(204).end()
})
/** null rather than 401, because "nobody is logged in" is a normal answer here. */
accountRoutes.get('/me', async (req, res) => void res.json(await currentAccount(req)))

accountRoutes.put('/business', requireAccount, async (req, res) => {
  res.json(await updateBusiness(accountOf(res).id, parse(businessInput, req.body)))
})
accountRoutes.get('/dashboard', requireAccount, async (_req, res) => void res.json(await getDashboard(accountOf(res))))
accountRoutes.post('/samples', requireAccount, async (_req, res) => {
  await loadSamples(accountOf(res))
  res.status(201).json({ ok: true })
})
accountRoutes.delete('/samples', requireAccount, async (_req, res) => void res.json({ removed: await removeSamples(accountOf(res).id) }))

accountRoutes.get('/connections', requireAccount, async (_req, res) => void res.json(await listConnections(accountOf(res).id)))
accountRoutes.delete('/connections/:id', requireAccount, async (req, res) => {
  if (!(await deleteConnection(accountOf(res).id, param(req, 'id')))) throw notFound('That connection')
  res.status(204).end()
})
