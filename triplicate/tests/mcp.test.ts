import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { Browser, CALLBACK, connectApp, mcpClient, startApp } from './harness.js'

let app: Awaited<ReturnType<typeof startApp>>
let owner: Browser
let link: Awaited<ReturnType<typeof connectApp>>
let claude: Awaited<ReturnType<typeof mcpClient>>

before(async () => {
  app = await startApp()
  owner = new Browser(app.base)
  await owner.signUp('Northline Studio')
  link = await connectApp(owner)
  claude = await mcpClient(app.base, link.tokens.access_token)
})
after(async () => {
  await claude?.client.close()
  await app.stop()
})

test('discovery matches what Claude requires', () => {
  assert.equal(link.challenge.status, 401)
  assert.equal(link.resource.resource, `${app.base}/mcp`)
  assert.deepEqual(link.as.code_challenge_methods_supported, ['S256'])
  assert.deepEqual(link.as.token_endpoint_auth_methods_supported, ['none'])
  assert.equal(link.returned.origin + link.returned.pathname, CALLBACK)
  assert.equal(link.returned.searchParams.get('state'), 'xyz')
  assert.equal(link.tokens.token_type, 'Bearer')
})

test('lists every tool with a description and safety annotations', async () => {
  const { tools } = await claude.client.listTools()
  assert.deepEqual(tools.map((t) => t.name).sort(), [
    'create_quote', 'delete_quote', 'duplicate_quote', 'get_business', 'get_pipeline', 'get_quote', 'list_quotes', 'publish_quote',
    'reply_to_client', 'save_rate', 'update_quote', 'withdraw_quote',
  ])
  for (const tool of tools) {
    assert.ok(tool.description && tool.title, tool.name)
    assert.ok(tool.annotations?.readOnlyHint || tool.annotations?.destructiveHint !== undefined, tool.name)
  }
})

test('a quote made by Claude is saved, editable in the app and signable by the client', async () => {
  await claude.call('save_rate', { name: 'Page design', unit: 'page', unitPrice: 12000 })
  const business = await claude.call('get_business')
  assert.equal(business.data.rateCard[0].unitPrice, 12000)

  const created = await claude.call('create_quote', {
    title: 'Clinic website', clientName: 'Leena Varghese', clientCompany: 'Meridian Dental',
    items: [{ name: 'Page design', quantity: 5, unit: 'page', unitPrice: 12000 }, { name: 'Copywriting', unitPrice: 10000, optional: true }],
  })
  assert.equal(created.isError, false, created.text)
  assert.equal(created.data.status, 'draft')
  assert.equal(created.data.totals.total, 70800)
  assert.equal(created.data.clientLink, undefined)

  // It is really in the database and visible to the person in the web app.
  const [listed] = (await owner.call('GET', '/api/quotes')).body
  assert.equal(listed.number, created.data.number)
  assert.equal(listed.createdBy, 'claude')
  const quote = (await owner.call('GET', `/api/quotes/${listed.id}`)).body

  // The person edits it, and Claude sees the edit.
  const edited = await owner.call('PATCH', `/api/quotes/${quote.id}`, { version: quote.version, title: 'Clinic website, phase 1', discountPercent: 10 })
  assert.equal(edited.status, 200)
  const reread = await claude.call('get_quote', { quote: created.data.number })
  assert.equal(reread.data.title, 'Clinic website, phase 1')
  assert.equal(reread.data.totals.total, 63720)

  // Claude publishes, the client picks the option and signs, and Claude can see the result.
  const published = await claude.call('publish_quote', { quote: created.data.number })
  const token = published.data.clientLink.split('/q/')[1]
  const client = new Browser(app.base)
  const page = (await client.call('GET', `/api/public/quotes/${token}`)).body
  await client.call('POST', `/api/public/quotes/${token}/view`)
  await client.call('POST', `/api/public/quotes/${token}/messages`, { body: 'Is hosting included?' })
  assert.equal((await claude.call('list_quotes', { status: 'sent' })).data[0].clientQuestionWaiting, true)
  assert.equal((await claude.call('reply_to_client', { quote: 'Q-0001', message: 'Yes, for a year.' })).isError, false)
  const option = page.items.find((i: any) => i.optional)
  const signed = await client.call('POST', `/api/public/quotes/${token}/sign`, { name: 'Leena Varghese', agree: true, selectedItemIds: [option.id], version: page.version })
  assert.equal(signed.status, 200, JSON.stringify(signed.body))
  assert.equal(signed.body.totals.total, 74340)

  const pipeline = await claude.call('get_pipeline')
  assert.deepEqual(pipeline.data.signed, { count: 1, value: 74340 })
  assert.equal(pipeline.data.winRatePercent, 100)

  // Signed means locked, for Claude too.
  const late = await claude.call('update_quote', { quote: 'Q-0001', changes: { title: 'Sneaky change' } })
  assert.equal(late.isError, true)
  assert.match(late.text, /signed/)
  assert.equal((await claude.call('delete_quote', { quote: 'Q-0001' })).isError, true)
  assert.equal((await claude.call('duplicate_quote', { quote: 'Q-0001' })).data.status, 'draft')
})

test('bad arguments come back as errors Claude can read', async () => {
  const missing = await claude.call('create_quote', { title: 'No items' })
  assert.equal(missing.isError, true)
  assert.match(missing.text, /items/)
  const unknown = await claude.call('get_quote', { quote: 'Q-9999' })
  assert.equal(unknown.isError, true)
  assert.match(unknown.text, /not found/)
})

test('one account can never reach another through MCP', async () => {
  const other = new Browser(app.base)
  await other.signUp()
  const { tokens } = await connectApp(other)
  const intruder = await mcpClient(app.base, tokens.access_token)
  assert.deepEqual((await intruder.call('list_quotes')).data, [])
  assert.equal((await intruder.call('get_quote', { quote: 'Q-0001' })).isError, true)
  const id = (await owner.call('GET', '/api/quotes')).body[0].id
  assert.equal((await intruder.call('delete_quote', { quote: id })).isError, true)
  await intruder.client.close()
})

test('OAuth refuses reuse, tampering and unknown destinations', async () => {
  const fresh = await connectApp(owner)
  const reused = await fresh.exchange(fresh.form)
  assert.equal(reused.status, 400)
  assert.equal(((await reused.json()) as any).error, 'invalid_grant')

  const refresh = { grant_type: 'refresh_token', refresh_token: fresh.tokens.refresh_token, client_id: fresh.client.client_id }
  const rotated: any = await (await fresh.exchange(refresh)).json()
  assert.ok(rotated.access_token && rotated.refresh_token !== fresh.tokens.refresh_token)
  assert.equal((await fresh.exchange(refresh)).status, 400)

  const evil = await owner.call('POST', '/api/oauth/decision', { ...fresh.params, redirect_uri: 'https://evil.example/cb', allow: true })
  assert.equal(evil.status, 400)
  const wrongResource = await owner.call('POST', '/api/oauth/decision', { ...fresh.params, resource: 'https://other.example/mcp', allow: true })
  assert.equal(wrongResource.status, 400)
  const decision = await owner.call('POST', '/api/oauth/decision', { ...fresh.params, allow: true })
  const wrongVerifier = await fresh.exchange({ ...fresh.form, code: new URL(decision.body.redirectTo).searchParams.get('code')!, code_verifier: 'x'.repeat(43) })
  assert.equal(wrongVerifier.status, 400)
  assert.equal((await new Browser(app.base).call('POST', '/api/oauth/decision', { ...fresh.params, allow: true })).status, 401)
})

test('Claude Code can return to any loopback port', async () => {
  const reg: any = await (await fetch(`${app.base}/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Claude Code', redirect_uris: ['http://localhost/callback'] }) })).json()
  const res = await owner.call('POST', '/api/oauth/decision', { ...link.params, client_id: reg.client_id, redirect_uri: 'http://localhost:51234/callback', allow: true })
  assert.equal(res.status, 200)
  assert.match(res.body.redirectTo, /^http:\/\/localhost:51234\/callback\?code=/)
})

test('disconnecting an app stops its token at once', async () => {
  const temp = await connectApp(owner)
  const [latest] = (await owner.call('GET', '/api/connections')).body
  assert.equal((await owner.call('DELETE', `/api/connections/${latest.id}`)).status, 204)
  const res = await fetch(`${app.base}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${temp.tokens.access_token}`, 'content-type': 'application/json' }, body: '{}' })
  assert.equal(res.status, 401)
})
