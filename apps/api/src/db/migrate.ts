import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'
import { resolveDatabaseUrl } from '../lib/db'

const url = resolveDatabaseUrl()
const client = postgres(url, { max: 1, prepare: false })
const db = drizzle(client)

try {
  await migrate(db, { migrationsFolder: './src/db/migrations' })
  console.log('Migrations applied.')
} catch (err) {
  process.exitCode = 1
  console.error('Migration failed:', err)
} finally {
  await client.end()
}
