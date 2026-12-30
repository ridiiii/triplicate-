/**
 * The assignment's demo, start to finish, in a real browser against the production build.
 * Run `npm run build` first, then `npm run test:browser`. Uses the Chrome or Edge already installed.
 * Set LIVE_URL to run it against a deployed app instead. That leaves one throwaway account behind.
 */
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { chromium, type Page } from 'playwright-core'
import { CALLBACK, mcpClient } from './harness.js'

const live = process.env.LIVE_URL
const base = live ?? 'http://localhost:3199'
const shots = process.env.SCREENSHOT_DIR
if (shots) mkdirSync(shots, { recursive: true })
let server: ChildProcess | undefined
if (!live) {
  const started = (server = spawn(process.execPath, ['build/index.js'], { env: { ...process.env, PORT: '3199', PUBLIC_URL: base, LOCAL_DATA_DIR: 'memory', DATABASE_URL: process.env.TEST_DATABASE_URL ?? '' }, stdio: ['ignore', 'pipe', 'inherit'] }))
  await new Promise<void>((resolve, reject) => {
  started.stdout!.on('data', (chunk) => String(chunk).includes('is running') && resolve())
  started.on('exit', (code) => reject(new Error(`Server exited with ${code}`)))
  })
}

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'chrome' })
const problems: string[] = []
const watch = (page: Page) => {
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
}
const step = (text: string) => console.log(`ok  ${text}`)
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }) }

try {
  const context = await browser.newContext({ viewport: { width: 1360, height: 850 } })
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  watch(page)

  await page.goto(base)
  await page.getByLabel('Under-cabinet lighting').check()
  await shot(page, '01-landing')

  await page.getByRole('link', { name: 'Create account' }).first().click()
  await page.getByLabel('Business name').fill('Northline Studio')
  await page.getByLabel('Email').fill(live ? `test-${randomBytes(5).toString('hex')}@example.com` : 'demo@example.com')
  await page.getByLabel('Password').fill('correct horse')
  await page.getByRole('button', { name: 'Create account' }).click()
  await page.getByText('Connect Claude to write your first quote').waitFor()
  await shot(page, '02-empty')
  step('sign up reaches an empty overview')

  // What Claude does when someone adds the connector.
  const client: any = await (await fetch(`${base}/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Claude', redirect_uris: [CALLBACK] }) })).json()
  const verifier = randomBytes(32).toString('base64url')
  const query = new URLSearchParams({ client_id: client.client_id, redirect_uri: CALLBACK, response_type: 'code', state: 's1', resource: `${base}/mcp`, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' })
  await context.route('https://claude.ai/**', (route) => route.fulfill({ body: 'back in Claude' }))
  await page.goto(`${base}/oauth/authorize?${query}`)
  await page.getByRole('heading', { name: 'Let Claude work with your quotes?' }).waitFor()
  await shot(page, '03-approve')
  await page.getByRole('button', { name: 'Allow', exact: true }).click()
  await page.waitForURL(/^https:\/\/claude\.ai/)
  const code = new URL(page.url()).searchParams.get('code')!
  const tokens: any = await (await fetch(`${base}/oauth/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: client.client_id, redirect_uri: CALLBACK, code_verifier: verifier }) })).json()
  const claude = await mcpClient(base, tokens.access_token)
  step('the consent screen connects Claude')

  await page.goto(`${base}/dashboard`)
  await page.getByText('Claude is connected').waitFor()
  await claude.call('save_rate', { name: 'Page design', description: 'Mobile first, two rounds of changes.', unit: 'page', unitPrice: 12000 })
  const made = await claude.call('create_quote', {
    title: 'Clinic website with online booking', clientName: 'Leena Varghese', clientCompany: 'Meridian Dental',
    intro: 'Thanks for showing me round the clinic. This covers a new website where patients can find you and book without calling.',
    items: [
      { name: 'Page design', description: 'Mobile first, two rounds of changes.', quantity: 5, unit: 'page', unitPrice: 12000 },
      { name: 'Booking set-up', description: 'Connected to your calendar.', unitPrice: 18000 },
      { name: 'Copywriting', description: 'One interview, then we write every page.', quantity: 5, unit: 'page', unitPrice: 3500, optional: true },
    ],
  })
  await page.getByRole('link', { name: /Clinic website with online booking/ }).first().waitFor()
  await shot(page, '04-overview')
  step('a quote created over MCP appears without a page refresh')

  await page.getByRole('link', { name: /Clinic website with online booking/ }).first().click()
  await page.getByLabel('Quote title').fill('Clinic website, phase 1')
  await page.getByLabel('Price each').nth(1).fill('20000')
  await page.getByLabel('Discount percent').fill('5')
  await shot(page, '05-editor')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.getByText('Saved.').waitFor()
  await page.reload()
  assert.equal(await page.getByLabel('Quote title').inputValue(), 'Clinic website, phase 1')
  assert.equal((await claude.call('get_quote', { quote: 'Q-0001' })).data.totals.total, 89680)
  step('edits survive a refresh, and Claude reads them back')

  // Claude and the person edit at the same time.
  await page.getByLabel('Client name').fill('Dr. Leena Varghese')
  await claude.call('update_quote', { quote: 'Q-0001', changes: { terms: 'Half on signing, half on launch.' } })
  await page.getByText('changed somewhere else').waitFor()
  await page.getByRole('button', { name: 'Load the new version' }).click()
  assert.equal(await page.getByLabel('Terms').inputValue(), 'Half on signing, half on launch.')
  step('a clash between Claude and the person is shown, not silently merged')

  await page.getByLabel('Client name').fill('')
  await page.getByRole('button', { name: 'Save and publish' }).click()
  await page.getByText('Needed before publishing').waitFor()
  await page.getByLabel('Client name').fill('Dr. Leena Varghese')
  await page.getByRole('button', { name: 'Save and publish' }).click()
  await page.getByText('Published. The client link is live.').waitFor()
  const link = (await page.locator('.link-box').textContent())!
  step('publishing checks the quote, then gives a client link')

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const visitor = await phone.newPage()
  visitor.setDefaultTimeout(8000)
  watch(visitor)
  await visitor.goto(link)
  await visitor.getByLabel(/Copywriting/).check()
  await shot(visitor, '06-client-phone')
  await visitor.getByPlaceholder(/Ask Northline Studio/).fill('Is hosting included?')
  await visitor.getByRole('button', { name: 'Send question' }).click()
  await visitor.getByText('Question sent.').waitFor()
  await page.locator('.rail').getByText('Is hosting included?').first().waitFor()
  await claude.call('reply_to_client', { quote: 'Q-0001', message: 'Yes, for the first year.' })
  await visitor.getByText('Yes, for the first year.').waitFor({ timeout: 20_000 })
  step('client questions and replies travel both ways')

  await visitor.getByRole('button', { name: 'Review and sign' }).click()
  await visitor.getByLabel('Type your full name').fill('Leena Varghese')
  await visitor.getByLabel(/I accept this quote/).check()
  await visitor.getByRole('button', { name: /^Sign for/ }).click()
  await visitor.getByText('Signed by Leena Varghese').waitFor()
  await visitor.waitForTimeout(700) // the paper changes colour
  assert.equal(await visitor.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'phone page scrolls sideways')
  await shot(visitor, '07-client-signed')
  await page.getByText('Client signed', { exact: true }).waitFor()
  await shot(page, '08-owner-signed')
  await page.emulateMedia({ media: 'print' })
  assert.equal(await page.locator('.nav').isVisible(), false)
  assert.equal(await page.locator('.sheet').isVisible(), true)
  await shot(page, '08-print')
  await page.emulateMedia({ media: null })
  step('the client signs on a phone and the owner sees it')

  await page.goto(`${base}/dashboard`)
  await page.locator('.copy-signed .copy-value').waitFor()
  const signedTotal = (await claude.call('get_pipeline')).data.signed.value
  assert.match((await page.locator('.copy-signed .copy-value').textContent())!.replace(/\D/g, ''), new RegExp(`^${String(signedTotal).replace(/\D/g, '')}`))
  step('overview totals match the records')

  await page.getByRole('button', { name: 'New quote' }).click()
  await page.getByLabel('Quote title').waitFor()
  await page.getByRole('button', { name: 'Delete quote' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete quote' }).click()
  await page.getByText('Deleted Q-0002.').waitFor()
  step('create and delete by hand')

  for (const [path, name] of [['/rates', '09-rates'], ['/connect', '10-connect'], ['/settings', '11-settings'], ['/quotes', '12-quotes']] as const) {
    await page.goto(base + path)
    await page.getByRole('heading', { level: 1 }).waitFor()
    await page.waitForTimeout(300)
    await shot(page, name)
  }
  if (shots) {
    await page.request.post(`${base}/api/samples`, { headers: { origin: base } })
    await page.goto(`${base}/dashboard`)
    await page.locator('.bars').waitFor()
    await shot(page, '13-overview-samples')
    await page.goto(`${base}/quotes`)
    await page.locator('.ledger').waitFor()
    await shot(page, '14-quotes-samples')
    await page.setViewportSize({ width: 390, height: 844 })
    for (const path of ['/', '/dashboard', '/quotes', '/rates', '/connect', '/settings']) {
      await page.goto(base + path)
      await page.getByRole('heading', { level: 1 }).first().waitFor()
      await page.waitForTimeout(300)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${path} scrolls sideways on a phone`)
      await shot(page, `15-phone${path.replace('/', '-')}`)
    }
  }
  await claude.client.close()
  assert.deepEqual(problems.filter((p) => !/status of (400|409) /.test(p)), [])
  step('no browser errors')
} catch (error) {
  console.error('FAILED', error, problems)
  process.exitCode = 1
} finally {
  await browser.close()
  server?.kill()
}
