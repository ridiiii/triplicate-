import { createHash, randomBytes } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import { createServer } from 'node:http'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

/** Starts the real app on a free port. Uses in-memory Postgres unless TEST_DATABASE_URL is given. */
export async function startApp() {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  process.env.PUBLIC_URL = base
  process.env.LOCAL_DATA_DIR = 'memory'
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? ''
  const { default: app } = await import('../server/app.js')
  const { database } = await import('../server/db/client.js')
  await database()
  server.on('request', app)
  return {
    base,
    stop: async () => {
      server.closeAllConnections()
      await new Promise((resolve) => server.close(resolve))
      await (await database()).close()
    },
  }
}

export class Browser {
  cookie = ''
  constructor(readonly base: string) {}
  async call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(this.base + path, {
      method,
      redirect: 'manual',
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(this.cookie ? { cookie: this.cookie } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const set = res.headers.get('set-cookie')
    if (set) this.cookie = set.split(';')[0]!
    const text = await res.text()
    return { status: res.status, headers: res.headers, body: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text }
  }
  async signUp(businessName = 'Test Studio', email = `${randomBytes(6).toString('hex')}@example.com`) {
    const res = await this.call('POST', '/api/signup', { businessName, email, password: 'correct horse' })
    if (res.status !== 201) throw new Error(JSON.stringify(res.body))
    return res.body
  }
}

export const CALLBACK = 'https://claude.ai/api/mcp/auth_callback'

/** The same steps Claude takes: discover, register, authorize with PKCE, exchange the code. */
export async function connectApp(browser: Browser) {
  const { base } = browser
  const challenge = await fetch(`${base}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
  const metadataUrl = /resource_metadata="([^"]+)"/.exec(challenge.headers.get('www-authenticate') ?? '')?.[1]
  const resource: any = await (await fetch(metadataUrl!)).json()
  const as: any = await (await fetch(`${resource.authorization_servers[0].replace(/\/$/, '')}/.well-known/oauth-authorization-server`)).json()
  const client: any = await (
    await fetch(as.registration_endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Claude', redirect_uris: [CALLBACK] }) })
  ).json()
  const verifier = randomBytes(32).toString('base64url')
  const params = {
    client_id: client.client_id, redirect_uri: CALLBACK, response_type: 'code', state: 'xyz', resource: resource.resource,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
  }
  const decision = await browser.call('POST', '/api/oauth/decision', { ...params, allow: true })
  const returned = new URL(decision.body.redirectTo)
  const form = { grant_type: 'authorization_code', code: returned.searchParams.get('code')!, client_id: client.client_id, redirect_uri: CALLBACK, code_verifier: verifier, resource: resource.resource }
  const exchange = (body: Record<string, string>) => fetch(as.token_endpoint, { method: 'POST', body: new URLSearchParams(body) })
  const tokens: any = await (await exchange(form)).json()
  return { challenge, resource, as, client, params, returned, form, exchange, tokens }
}

export async function mcpClient(base: string, accessToken: string) {
  const client = new Client({ name: 'test', version: '1.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${accessToken}` } } }))
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result: any = await client.callTool({ name, arguments: args })
    const text: string = result.content[0].text
    const json = text.indexOf('\n\n')
    return { text, isError: Boolean(result.isError), data: json < 0 ? undefined : JSON.parse(text.slice(json + 2)) }
  }
  return { client, call }
}
