import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { Browser, startApp } from './harness.js'

let app: Awaited<ReturnType<typeof startApp>>
let owner: Browser
before(async () => {
  app = await startApp()
  owner = new Browser(app.base)
  await owner.signUp('Northline Studio', 'owner@example.com')
})
after(() => app.stop())

const line = { name: 'Work', unitPrice: 1000 }
const draft = async (extra = {}) => (await owner.call('POST', '/api/quotes', { title: 'Job', clientName: 'Asha', items: [line], ...extra })).body
const live = async (extra = {}) => {
  const quote = await draft(extra)
  const res = await owner.call('POST', `/api/quotes/${quote.id}/publish`)
  assert.equal(res.status, 200, JSON.stringify(res.body))
  return { quote: res.body, token: res.body.clientLink.split('/q/')[1] as string }
}
const sign = (token: string, version: number, extra = {}) =>
  new Browser(app.base).call('POST', `/api/public/quotes/${token}/sign`, { name: 'Asha Rao', agree: true, selectedItemIds: [], version, ...extra })

test('accounts: sessions, wrong passwords, duplicates, logout', async () => {
  const b = new Browser(app.base)
  assert.equal((await b.call('GET', '/api/me')).body, null)
  assert.equal((await b.call('GET', '/api/quotes')).status, 401)
  assert.equal((await b.call('POST', '/api/login', { email: 'owner@example.com', password: 'nope' })).status, 401)
  assert.equal((await b.call('POST', '/api/signup', { businessName: 'X', email: 'OWNER@example.com', password: 'longenough' })).status, 409)
  assert.equal((await b.call('POST', '/api/login', { email: 'Owner@Example.com', password: 'correct horse' })).status, 200)
  assert.equal((await b.call('GET', '/api/me')).body.email, 'owner@example.com')
  const stolen = b.cookie
  await b.call('POST', '/api/logout')
  b.cookie = stolen
  assert.equal((await b.call('GET', '/api/me')).body, null)
})

test('writes from another site are refused', async () => {
  assert.equal((await owner.call('POST', '/api/quotes', { title: 'x', items: [] }, { origin: 'https://evil.example' })).status, 403)
})

test('validation names the field that is wrong', async () => {
  const res = await owner.call('POST', '/api/quotes', { title: '', items: [{ name: 'a', unitPrice: -5 }] })
  assert.equal(res.status, 400)
  assert.ok(res.body.error.fields.title && res.body.error.fields['items.0.unitPrice'])
  assert.equal((await owner.call('POST', '/api/quotes', { title: 'x', items: [], validUntil: '2027-02-31' })).status, 400)
})

test('create, edit, search, filter, duplicate, delete', async () => {
  const quote = await draft({ title: 'Garden wall 100%' })
  const changed = await owner.call('PATCH', `/api/quotes/${quote.id}`, { version: quote.version, items: [{ name: 'Bricks', quantity: 2.5, unitPrice: 99.99 }] })
  assert.equal(changed.body.items[0].lineTotal, 249.98)
  assert.equal(changed.body.version, quote.version + 1)
  assert.equal((await owner.call('GET', '/api/quotes?search=wall%20100%25')).body.length, 1)
  assert.equal((await owner.call('GET', `/api/quotes?search=${quote.number}&status=draft`)).body.length, 1)
  assert.equal((await owner.call('GET', `/api/quotes?search=${quote.number}&status=signed`)).body.length, 0)
  const copy = (await owner.call('POST', `/api/quotes/${quote.id}/duplicate`)).body
  assert.notEqual(copy.number, quote.number)
  assert.equal(copy.totals.total, changed.body.totals.total)
  assert.equal((await owner.call('DELETE', `/api/quotes/${copy.id}`)).status, 204)
  assert.equal((await owner.call('GET', `/api/quotes/${copy.id}`)).status, 404)
})

test('an edit based on an old version is refused, not merged', async () => {
  const quote = await draft()
  await owner.call('PATCH', `/api/quotes/${quote.id}`, { version: quote.version, title: 'First' })
  const second = await owner.call('PATCH', `/api/quotes/${quote.id}`, { version: quote.version, title: 'Second' })
  assert.equal(second.status, 409)
  assert.equal(second.body.error.code, 'stale')
})

test('drafts are private and need a client and a price before publishing', async () => {
  const quote = await draft({ clientName: '' })
  assert.equal((await owner.call('POST', `/api/quotes/${quote.id}/publish`)).status, 400)
  const past = await draft({ validUntil: '2020-01-01' })
  assert.equal((await owner.call('POST', `/api/quotes/${past.id}/publish`)).status, 400)
  const { quote: sent, token } = await live()
  assert.equal((await new Browser(app.base).call('GET', `/api/public/quotes/${token}`)).status, 200)
  await owner.call('POST', `/api/quotes/${sent.id}/withdraw`)
  assert.equal((await new Browser(app.base).call('GET', `/api/public/quotes/${token}`)).status, 404)
})

test('the public page leaks nothing private', async () => {
  const { token } = await live({ clientEmail: 'asha@example.com' })
  const { body } = await new Browser(app.base).call('GET', `/api/public/quotes/${token}`)
  for (const secret of ['id', 'clientEmail', 'events', 'viewCount', 'clientLink']) assert.equal(secret in body, false, secret)
})

test('the client signs exactly what they saw', async () => {
  const { quote, token } = await live()
  await owner.call('PATCH', `/api/quotes/${quote.id}`, { version: quote.version, items: [{ name: 'Work', unitPrice: 9000 }] })
  const stale = await sign(token, quote.version)
  assert.equal(stale.status, 409)
  assert.equal(stale.body.error.code, 'stale')
  assert.equal((await sign(token, quote.version + 1, { agree: false })).status, 400)
  assert.equal((await sign(token, quote.version + 1, { selectedItemIds: ['made-up'] })).status, 400)
  assert.equal((await sign(token, quote.version + 1)).status, 200)
  assert.equal((await sign(token, quote.version + 1)).status, 409)
  const locked = await owner.call('PATCH', `/api/quotes/${quote.id}`, { version: quote.version + 1, title: 'x' })
  assert.equal(locked.body.error.code, 'signed')
  assert.equal((await owner.call('DELETE', `/api/quotes/${quote.id}`)).status, 409)
})

test('two people signing at once produce one signature', async () => {
  const { quote, token } = await live()
  const results = await Promise.all([sign(token, quote.version), sign(token, quote.version), sign(token, quote.version)])
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409])
})

test('opening your own link is not counted as a client view', async () => {
  const { quote, token } = await live()
  await owner.call('POST', `/api/public/quotes/${token}/view`)
  assert.equal((await owner.call('GET', `/api/quotes/${quote.id}`)).body.viewCount, 0)
  await new Browser(app.base).call('POST', `/api/public/quotes/${token}/view`)
  assert.equal((await owner.call('GET', `/api/quotes/${quote.id}`)).body.viewCount, 1)
})

test('declining keeps the reason and publishing again reopens it', async () => {
  const { quote, token } = await live()
  await new Browser(app.base).call('POST', `/api/public/quotes/${token}/decline`, { reason: 'Over budget' })
  const declined = (await owner.call('GET', `/api/quotes/${quote.id}`)).body
  assert.equal(declined.status, 'declined')
  assert.equal(declined.declineReason, 'Over budget')
  assert.equal((await owner.call('POST', `/api/quotes/${quote.id}/publish`)).body.status, 'sent')
})

test('dashboard numbers follow the records, and samples come out cleanly', async () => {
  const b = new Browser(app.base)
  await b.signUp()
  const read = async () => (await b.call('GET', '/api/dashboard')).body.pipeline
  assert.deepEqual((await read()).draft, { count: 0, value: 0 })
  assert.equal((await read()).winRatePercent, null)
  await b.call('POST', '/api/quotes', { title: 'Mine', taxPercent: 0, items: [{ name: 'a', unitPrice: 500 }] })
  await b.call('POST', '/api/samples')
  const loaded = await read()
  assert.equal(loaded.sampleCount, 6)
  assert.equal(loaded.winRatePercent, 75)
  assert.equal((await b.call('POST', '/api/samples')).status, 409)
  assert.equal((await b.call('DELETE', '/api/samples')).body.removed, 6)
  const clean = await read()
  assert.deepEqual(clean.draft, { count: 1, value: 500 })
  assert.equal(clean.sampleCount, 0)
})

test('rate card and business settings', async () => {
  const rate = (await owner.call('POST', '/api/rates', { name: 'Hour', unit: 'hour', unitPrice: 1500 })).body
  assert.equal((await owner.call('PUT', `/api/rates/${rate.id}`, { ...rate, unitPrice: 1750.5 })).body.unitPrice, 1750.5)
  const stranger = new Browser(app.base)
  await stranger.signUp()
  assert.equal((await stranger.call('DELETE', `/api/rates/${rate.id}`)).status, 404)
  assert.equal((await owner.call('DELETE', `/api/rates/${rate.id}`)).status, 204)
  const me = (await owner.call('GET', '/api/me')).body
  const saved = await owner.call('PUT', '/api/business', { ...me, currency: 'USD', taxPercent: 7.25, taxLabel: 'Sales tax' })
  assert.equal(saved.body.taxPercent, 7.25)
  assert.equal((await draft()).currency, 'USD')
})
