import { existsSync } from 'node:fs'

if (existsSync('.env')) process.loadEnvFile('.env') // real environment variables win over the file

const trimSlash = (value: string) => value.replace(/\/+$/, '')

function resolvePublicUrl(port: number) {
  const { PUBLIC_URL, VERCEL_PROJECT_PRODUCTION_URL, RENDER_EXTERNAL_URL } = process.env
  if (PUBLIC_URL) return trimSlash(PUBLIC_URL)
  if (VERCEL_PROJECT_PRODUCTION_URL) return `https://${trimSlash(VERCEL_PROJECT_PRODUCTION_URL)}`
  if (RENDER_EXTERNAL_URL) return trimSlash(RENDER_EXTERNAL_URL)
  // `npm run dev` serves the site from Vite, which forwards API and MCP calls here.
  return `http://localhost:${process.env.npm_lifecycle_event === 'dev:api' ? 5173 : port}`
}

const hosted = Boolean(process.env.VERCEL || process.env.RENDER)
const port = Number(process.env.PORT || 3000)
const publicUrl = resolvePublicUrl(port)
if (hosted && publicUrl.startsWith('http://localhost')) {
  throw new Error('PUBLIC_URL is not set. Set it to the address of this app, for example https://triplicate.vercel.app')
}

export const config = {
  port,
  publicUrl,
  mcpUrl: `${publicUrl}/mcp`,
  databaseUrl: process.env.DATABASE_URL || process.env.POSTGRES_URL || '',
  /** Where embedded Postgres keeps its files when DATABASE_URL is empty. "memory" is used by the tests. */
  localDataDir: process.env.LOCAL_DATA_DIR || './.data/postgres',
  hosted,
  secureCookies: publicUrl.startsWith('https://'),
} as const
