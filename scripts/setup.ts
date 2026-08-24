#!/usr/bin/env bun
/**
 * One-shot bootstrap for a project generated from this starter.
 *
 *   bun run setup                 # interactive
 *   bun run setup "Acme Ops"      # non-interactive, slug derived
 *   bun run setup "Acme Ops" acme # non-interactive, explicit slug
 *
 * Rewrites the handful of places the product name is baked in, then writes a
 * .env with a freshly generated BETTER_AUTH_SECRET.
 *
 * Every rewrite below targets a *field* (`"name": ...`, `<title>...</title>`)
 * rather than the placeholder text, so re-running this after a rename works
 * and does the right thing. It never touches an existing .env.
 */
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'

const ROOT = new URL('..', import.meta.url).pathname

function at(relativePath: string): string {
  return `${ROOT}${relativePath}`
}

function toSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Postgres identifiers can't contain `-` without quoting everywhere. */
function toDbName(slug: string): string {
  return slug.replace(/-/g, '_')
}

async function edit(
  relativePath: string,
  replacements: Array<[pattern: RegExp, replacement: string]>,
): Promise<void> {
  const path = at(relativePath)
  const original = await Bun.file(path).text()
  let next = original
  for (const [pattern, replacement] of replacements) {
    if (!pattern.test(next)) {
      throw new Error(`setup: no match for ${pattern} in ${relativePath} — edit it by hand`)
    }
    next = next.replace(pattern, replacement)
  }
  if (next !== original) {
    await Bun.write(path, next)
    console.log(`  updated ${relativePath}`)
  }
}

// ─── Gather inputs ─────────────────────────────────────────────────────

const [argName, argSlug] = process.argv.slice(2)
// A name on the command line means "don't ask me anything" — the derived
// slug is used unless one was passed too.
const interactive = argName === undefined

const appName = (argName ?? prompt('Project name (shown in the UI, e.g. "Acme Ops"):') ?? '').trim()
if (!appName) {
  console.error('A project name is required.')
  process.exit(1)
}

const defaultSlug = toSlug(appName)
if (!defaultSlug) {
  console.error(`Could not derive a slug from "${appName}" — pass one explicitly.`)
  process.exit(1)
}

const promptedSlug = interactive ? prompt(`Package/database slug [${defaultSlug}]:`) : undefined
const slug = (argSlug ?? promptedSlug ?? '').trim() || defaultSlug
if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
  console.error(`Invalid slug "${slug}" — use lowercase letters, digits, and single hyphens.`)
  process.exit(1)
}

const dbName = toDbName(slug)
const devUrl = `postgres://${dbName}:${dbName}@localhost:5433/${dbName}`
const testUrl = `postgres://${dbName}:${dbName}@localhost:5433/${dbName}_test`

console.log(`\nSetting up "${appName}" (slug: ${slug})\n`)

// ─── Rewrite the branded fields ────────────────────────────────────────

await edit('package.json', [[/"name": "[^"]*"/, `"name": "${slug}"`]])

await edit('apps/web/index.html', [[/<title>[^<]*<\/title>/, `<title>${appName}</title>`]])

await edit('apps/web/src/lib/app-config.ts', [
  [/VITE_APP_NAME \|\| '[^']*'/, `VITE_APP_NAME || '${appName.replace(/'/g, "\\'")}'`],
])

await edit('.env.example', [
  [/^DATABASE_URL=.*$/m, `DATABASE_URL=${devUrl}`],
  [/^TEST_DATABASE_URL=.*$/m, `TEST_DATABASE_URL=${testUrl}`],
  [/^POSTGRES_USER=.*$/m, `POSTGRES_USER=${dbName}`],
  [/^POSTGRES_PASSWORD=.*$/m, `POSTGRES_PASSWORD=${dbName}`],
  [/^POSTGRES_DB=.*$/m, `POSTGRES_DB=${dbName}`],
  [/^VITE_APP_NAME=.*$/m, `VITE_APP_NAME=${appName}`],
  [/^SERVICE_NAME=.*$/m, `SERVICE_NAME=${slug}-api`],
])

// Only the H1 — the rest of the README is starter documentation the new
// project is expected to rewrite by hand.
await edit('README.md', [[/^# .*$/m, `# ${appName}`]])

// ─── Write .env ────────────────────────────────────────────────────────

const envPath = at('.env')
if (existsSync(envPath)) {
  console.log('\n  .env already exists — left untouched.')
} else {
  const secret = randomBytes(32).toString('base64')
  const env = (await Bun.file(at('.env.example')).text()).replace(
    /^BETTER_AUTH_SECRET=.*$/m,
    `BETTER_AUTH_SECRET=${secret}`,
  )
  await Bun.write(envPath, env)
  console.log('\n  wrote .env (with a generated BETTER_AUTH_SECRET)')
}

// ─── What's left for a human ───────────────────────────────────────────

console.log(`
Done. Next:

  bun install
  bun run db:up                 # start local Postgres, create both databases
  bun run db:migrate
  bun run dev:create-user -- you@example.com password123 "Your Name" admin
  bun run dev                   # api on :3000, web on :5173

Then make it yours:

  - Replace the placeholder mark: apps/web/public/favicon.svg and the inline
    Logo in apps/web/src/components/app-shell.tsx.
  - Rebrand the palette: the @theme block in apps/web/src/index.css.
  - Point git somewhere new: git remote set-url origin <your repo>
  - Read AGENTS.md, then scaffold your first module with /new-module.
  - When you no longer need the task/project example, follow
    "Removing the example modules" in README.md.
`)
