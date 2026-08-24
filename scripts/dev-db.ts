#!/usr/bin/env bun
/**
 * Bring the local docker-compose Postgres up and create the database
 * TEST_DATABASE_URL points at. The container image already provisions
 * POSTGRES_DB on first boot; the test database is the one nothing else
 * creates.
 *
 * Run via `bun run db:up` (which passes --env-file=.env).
 *
 * This script deliberately never reads DATABASE_URL. That variable is
 * routinely repointed at a staging or production database during normal work,
 * and nothing here should be able to reach one — every statement below runs
 * inside the local container via `docker exec`, and TEST_DATABASE_URL is
 * checked to be local before it is used.
 *
 * Why a script and not a one-liner in package.json: the container is resolved
 * through `docker compose ps -q` rather than a hard-coded name, so two
 * projects generated from this starter can run their databases side by side.
 */
import { $ } from 'bun'

const COMPOSE_FILE = new URL('../docker-compose.yml', import.meta.url).pathname
const HEALTH_TIMEOUT_MS = 60_000
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0'])

function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value)
    throw new Error(`${name} is not set — copy .env.example to .env (or run bun run setup)`)
  return value
}

const postgresUser = requireEnv('POSTGRES_USER')
const postgresDatabase = requireEnv('POSTGRES_DB')

const testUrl = (() => {
  try {
    return new URL(requireEnv('TEST_DATABASE_URL'))
  } catch {
    throw new Error(`TEST_DATABASE_URL is not a valid URL: ${process.env.TEST_DATABASE_URL}`)
  }
})()

if (!LOCAL_HOSTS.has(testUrl.hostname)) {
  throw new Error(
    `TEST_DATABASE_URL points at "${testUrl.hostname}", not the local container. ` +
      'Refusing to run — the integration suite seeds rows and never tears them down, ' +
      'so it must never touch a shared or remote database.',
  )
}

const testDatabase = testUrl.pathname.replace(/^\//, '')
if (!testDatabase) throw new Error(`TEST_DATABASE_URL has no database name: ${testUrl.href}`)

if (testDatabase === postgresDatabase) {
  // Not a style nit: sharing one database means the integration suite's
  // undeleted rows accumulate in the database `bun run dev` reads.
  throw new Error(
    `TEST_DATABASE_URL must name a different database than POSTGRES_DB (both are "${testDatabase}")`,
  )
}

console.log('Starting the local Postgres container…')
await $`docker compose -f ${COMPOSE_FILE} up -d postgres`

const containerId = (await $`docker compose -f ${COMPOSE_FILE} ps -q postgres`.text()).trim()
if (!containerId) throw new Error('docker compose did not report a postgres container')

process.stdout.write('Waiting for it to report healthy')
const deadline = Date.now() + HEALTH_TIMEOUT_MS
for (;;) {
  const status = (
    await $`docker inspect -f {{.State.Health.Status}} ${containerId}`.nothrow().text()
  ).trim()
  if (status === 'healthy') break
  if (Date.now() > deadline) {
    throw new Error(`\nPostgres never became healthy (last status: ${status || 'unknown'})`)
  }
  process.stdout.write('.')
  await Bun.sleep(1000)
}
console.log(' ok')

// `CREATE DATABASE` has no IF NOT EXISTS, so a second run is expected to fail
// with 42P04 (duplicate_database) — that's the idempotent path, not an error.
const result =
  await $`docker exec -i ${containerId} psql -U ${postgresUser} -d postgres -v ON_ERROR_STOP=1 -c ${`CREATE DATABASE "${testDatabase}"`}`
    .nothrow()
    .quiet()
const stderr = result.stderr.toString()
if (result.exitCode === 0) {
  console.log(`Created test database "${testDatabase}".`)
} else if (stderr.includes('already exists')) {
  console.log(`Test database "${testDatabase}" already exists.`)
} else {
  throw new Error(`Failed to create test database "${testDatabase}":\n${stderr}`)
}

console.log(
  `\nReady on ${testUrl.host}. Dev database "${postgresDatabase}", test database "${testDatabase}".` +
    '\nNext: bun run db:migrate',
)
