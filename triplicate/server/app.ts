import express from 'express'
import { database } from './db/client.js'
import { AppError } from './lib/errors.js'
import { errorHandler, sameOriginWrites } from './lib/http.js'
import { mcpRoutes } from './mcp/router.js'
import { accountRoutes } from './routes/account.js'
import { consentRoutes, oauthProtocolRoutes } from './routes/oauth.js'
import { publicRoutes } from './routes/public.js'
import { quoteRoutes } from './routes/quotes.js'
import { rateRoutes } from './routes/rates.js'

const app = express()
app.disable('x-powered-by')
app.set('trust proxy', 1) // one proxy in front: Vercel or Render
app.use((_req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY' })
  next()
})
app.use(express.json({ limit: '1mb' }))

app.use(mcpRoutes)
app.use('/oauth', oauthProtocolRoutes)

const api = express.Router()
api.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
api.use(sameOriginWrites)
api.get('/health', async (_req, res) => {
  await (await database()).query('select 1')
  res.json({ ok: true })
})
api.use('/oauth', consentRoutes)
api.use('/quotes', quoteRoutes)
api.use('/rates', rateRoutes)
api.use('/public/quotes', publicRoutes)
api.use(accountRoutes)
api.use(() => {
  throw new AppError(404, 'There is nothing at this address.', 'not_found')
})
app.use('/api', api)
app.use(errorHandler)

export default app
