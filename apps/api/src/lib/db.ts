import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from '../db/schema'

type DrizzleClient = ReturnType<typeof drizzle<typeof schema>>

let _db: DrizzleClient | null = null

// NODE_ENV=test always uses TEST_DATABASE_URL, with no fallback to
// DATABASE_URL. The integration suite seeds rows and never tears them down,
// so a fallback would let a test run silently accumulate orphaned data in
// whatever DATABASE_URL points at — including a shared or remote dev
// database. Throwing instead makes the misconfiguration loud. Point
// TEST_DATABASE_URL at the local docker-compose Postgres on its own database
// name (`bun run db:up` creates it).
export function resolveDatabaseUrl(): string {
  if (process.env.NODE_ENV === 'test') {
    const url = process.env.TEST_DATABASE_URL
    if (!url) {
      throw new Error('TEST_DATABASE_URL env var is required when NODE_ENV=test — see .env.example')
    }
    return url
  }
  const url = process.env.DATABASE_URL
  if (!url) {
    throw new Error('DATABASE_URL env var is required')
  }
  return url
}

function getDb(): DrizzleClient {
  if (_db) return _db
  const url = resolveDatabaseUrl()
  const client = postgres(url, {
    max: process.env.NODE_ENV === 'production' ? 10 : 5,
    prepare: false,
  })
  _db = drizzle(client, { schema, casing: 'snake_case' })
  return _db
}

// Lazily-initialized so importing this module never fails when DATABASE_URL
// is unset (e.g. running typecheck/lint in CI without a database).
export const db = new Proxy({} as DrizzleClient, {
  get(_target, prop, receiver) {
    return Reflect.get(getDb(), prop, receiver)
  },
}) as DrizzleClient

export type DB = DrizzleClient
