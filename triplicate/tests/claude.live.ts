/**
 * Real Claude, real tools: starts the app, signs in the way a connector does, then asks Claude Code for a quote in plain words.
 * Needs the `claude` command, logged in. Uses a little of your own Claude plan. Run with `npm run test:claude`.
 * Set LIVE_URL to use a deployed app instead of a local one.
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Browser, connectApp, startApp } from './harness.js'

const live = process.env.LIVE_URL
const app = live ? { base: live, stop: async () => {} } : await startApp()
const owner = new Browser(app.base)
await owner.signUp('Northline Studio')
await owner.call('POST', '/api/rates', { name: 'Page design', unit: 'page', unitPrice: 12000 })
await owner.call('POST', '/api/rates', { name: 'Copywriting', unit: 'page', unitPrice: 3500 })
const { tokens } = await connectApp(owner)

const dir = mkdtempSync(path.join(tmpdir(), 'triplicate-'))
const configFile = path.join(dir, 'mcp.json')
writeFileSync(configFile, JSON.stringify({ mcpServers: { triplicate: { type: 'http', url: `${app.base}/mcp`, headers: { Authorization: `Bearer ${tokens.access_token}` } } } }))

const prompt = 'Use Triplicate to quote Leena Varghese at Meridian Dental for a five-page website from my rate card, with copywriting for those pages as an option. Do not publish it. Reply with the quote number and total only.'
const answer = await new Promise<string>((resolve, reject) => {
  const child = spawn('claude', ['-p', '--model', 'sonnet', '--mcp-config', JSON.stringify(configFile), '--strict-mcp-config', '--allowedTools', 'mcp__triplicate__get_business,mcp__triplicate__create_quote,mcp__triplicate__get_quote'], { cwd: dir, stdio: ['pipe', 'pipe', 'inherit'], shell: true })
  child.stdin.end(prompt)
  let out = ''
  child.stdout.on('data', (d) => (out += d))
  child.on('error', reject)
  child.on('exit', (code) => (code ? reject(new Error(`claude exited with ${code}: ${out}`)) : resolve(out)))
})
console.log(`Claude said: ${answer.trim()}`)

const [summary] = (await owner.call('GET', '/api/quotes')).body
assert.ok(summary, 'Claude did not create a quote')
const quote = (await owner.call('GET', `/api/quotes/${summary.id}`)).body
console.log(`Saved: ${quote.number}, ${quote.title}, ${quote.status}, by ${quote.createdBy}, total ${quote.totals.total}`)
for (const item of quote.items) console.log(`  ${item.quantity} x ${item.unitPrice} ${item.name}${item.optional ? ' (optional)' : ''}`)
assert.equal(quote.createdBy, 'claude')
assert.equal(quote.status, 'draft')
assert.equal(quote.totals.total, 70800) // 5 pages at 12,000 plus 18% GST; the option is not counted
assert.ok(quote.items.some((i: any) => i.optional && i.unitPrice === 3500 && i.quantity === 5))
console.log('ok  real Claude created the right quote through MCP')
rmSync(dir, { recursive: true })
await app.stop()
