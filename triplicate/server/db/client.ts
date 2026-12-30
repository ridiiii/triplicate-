import { mkdirSync } from 'node:fs'
import pg from 'pg'
import { config } from '../config.js'
import { schema } from './schema.js'

export type Row = Record<string, any>
export interface Queryable {
  query<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>
}
export interface Database extends Queryable {
  transaction<T>(run: (tx: Queryable) => Promise<T>): Promise<T>
  close(): Promise<void>
}

function connectPostgres(connectionString: string): { db: Database; migrate: () => Promise<void> } {
  pg.types.setTypeParser(pg.types.builtins.INT8, Number)
  const pool = new pg.Pool({ connectionString, max: config.hosted ? 3 : 10, idleTimeoutMillis: 10_000 })
  pool.on('error', (error) => console.error('Idle database connection failed:', error.message))
  return {
    migrate: async () => {
      // A multi-statement query is one implicit transaction, so the lock covers the whole schema.
      await pool.query(`select pg_advisory_xact_lock(727001);${schema}`)
    },
    db: {
      query: async <T extends Row>(sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows as T[],
      transaction: async (run) => {
        const client = await pool.connect()
        try {
          await client.query('begin')
          const result = await run({
            query: async <T extends Row>(sql: string, params: unknown[] = []) => (await client.query(sql, params)).rows as T[],
          })
          await client.query('commit')
          return result
        } catch (error) {
          await client.query('rollback').catch(() => {})
          throw error
        } finally {
          client.release()
        }
      },
      close: () => pool.end(),
    },
  }
}

async function connectEmbedded(): Promise<{ db: Database; migrate: () => Promise<void> }> {
  if (config.hosted) throw new Error('DATABASE_URL is not set. Add a Postgres connection string to the environment.')
  const moduleName = '@electric-sql/pglite' // development-only dependency, so keep bundlers from following it
  const { PGlite } = (await import(moduleName)) as typeof import('@electric-sql/pglite')
  const inMemory = config.localDataDir === 'memory'
  if (!inMemory) mkdirSync(config.localDataDir, { recursive: true })
  const lite = await PGlite.create(inMemory ? undefined : config.localDataDir)
  return {
    migrate: async () => void (await lite.exec(schema)),
    db: {
      query: async <T extends Row>(sql: string, params: unknown[] = []) => (await lite.query<T>(sql, params)).rows,
      transaction: (run) =>
        lite.transaction((tx) =>
          run({ query: async <T extends Row>(sql: string, params: unknown[] = []) => (await tx.query<T>(sql, params)).rows }),
        ) as Promise<any>,
      close: () => lite.close(),
    },
  }
}

let ready: Promise<Database> | undefined

/** Connects and applies the schema once per process. A failed attempt is retried on the next call. */
export function database(): Promise<Database> {
  ready ??= (async () => {
    const { db, migrate } = config.databaseUrl ? connectPostgres(config.databaseUrl) : await connectEmbedded()
    await migrate()
    return db
  })().catch((error) => {
    ready = undefined
    throw error
  })
  return ready
}
