import { existsSync } from 'node:fs'
import path from 'node:path'
import express from 'express'
import app from './app.js'
import { config } from './config.js'
import { database } from './db/client.js'

/** Runs the whole product as one Node process (local use, Render, any container). Vercel uses api/index.js instead. */
const site = path.resolve('dist')
const server = express()
if (existsSync(site)) {
  server.use(express.static(site, { index: false, maxAge: '1h' }))
  server.get(/^\/(?!api\/|mcp$|oauth\/|\.well-known\/)/, (_req, res) => res.sendFile(path.join(site, 'index.html')))
}
server.use(app)

await database()
server.listen(config.port, () => {
  console.log(`Triplicate is running at ${config.publicUrl}`)
  console.log(`MCP endpoint: ${config.mcpUrl}`)
  console.log(config.databaseUrl ? 'Database: Postgres' : `Database: embedded Postgres in ${config.localDataDir}`)
})
