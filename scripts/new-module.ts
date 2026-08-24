#!/usr/bin/env bun
/**
 * Scaffold a domain module end to end.
 *
 *   bun run new:module note
 *   bun run new:module invoice-line
 *
 * Generates the eight files a module is made of, then makes the mechanical
 * edits to the six shared files that must be kept in step — the index
 * re-exports, the permission matrix, the audit action codes, the API route
 * mount, the web route, the nav entry.
 *
 * Why a script and not a prompt: those six edits are exactly what gets
 * forgotten, and three of them fail *silently* (a module with no route mount
 * 404s; a page with no route is unreachable). The other three are caught by
 * the type checker, which is fine but still costs a round trip. Doing them
 * deterministically is strictly better than asking a model to remember.
 *
 * What it deliberately does NOT do: choose your entity's fields, or decide
 * which roles can do what. Those are the parts that need judgment, so the
 * generated code carries an obviously-placeholder shape (name + description)
 * and prints a checklist rather than guessing. See
 * docs/workflows/new-module.md.
 *
 * Every edit below is anchored on a string that must already exist. If an
 * anchor is missing (you restructured a file, or removed the example
 * modules), that edit is reported as skipped instead of being forced — a
 * scaffolder that half-applies an edit is worse than one that says it
 * couldn't.
 */
import { existsSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname

// ─── Naming ─────────────────────────────────────────────────────────────

const raw = process.argv[2]
if (!raw) {
  console.error(
    'Usage: bun run new:module <name>   (kebab-case, singular — e.g. note, invoice-line)',
  )
  process.exit(1)
}
if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(raw)) {
  console.error(
    `Invalid module name "${raw}". Use lowercase kebab-case, singular: note, invoice-line.`,
  )
  process.exit(1)
}

const parts = raw.split('-')
const kebab = raw
const camel = parts.map((p, i) => (i === 0 ? p : p[0]?.toUpperCase() + p.slice(1))).join('')
const Pascal = parts.map((p) => (p[0]?.toUpperCase() ?? '') + p.slice(1)).join('')
const snake = parts.join('_')

/** English plural, good enough for identifiers; override by renaming after. */
function pluralize(word: string): string {
  if (/(s|x|z|ch|sh)$/.test(word)) return `${word}es`
  if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ies`
  return `${word}s`
}

const kebabPlural = [...parts.slice(0, -1), pluralize(parts.at(-1) ?? '')].join('-')
const camelPlural = pluralize(camel)
const PascalPlural = pluralize(Pascal)
// Human label for the nav entry: "Invoice lines".
const label =
  (parts[0] ?? '').replace(/^./, (c) => c.toUpperCase()) +
  (parts.length > 1 ? ` ${parts.slice(1).join(' ')}` : '')
const labelPlural = pluralize(label)

const names = { kebab, camel, Pascal, snake, kebabPlural, camelPlural, PascalPlural, labelPlural }

/**
 * Property access for the Hono RPC client. Dot notation where the segment is
 * a valid identifier (`api.notes`), brackets where it isn't
 * (`api['invoice-lines']`, `[':id']`). Biome's useLiteralKeys rejects a
 * bracket access that *could* have been a dot, so this can't just always use
 * brackets.
 */
function access(segment: string): string {
  return /^[A-Za-z_$][\w$]*$/.test(segment) ? `.${segment}` : `[${JSON.stringify(segment)}]`
}

const rpc = `api${access(kebabPlural)}`
const rpcById = `${rpc}${access(':id')}`

// ─── File helpers ───────────────────────────────────────────────────────

const created: string[] = []
const edited: string[] = []
const skipped: string[] = []

function write(relative: string, content: string): void {
  const path = `${ROOT}${relative}`
  if (existsSync(path)) {
    skipped.push(`${relative} — already exists, left untouched`)
    return
  }
  mkdirSync(dirname(path), { recursive: true })
  Bun.write(path, content)
  created.push(relative)
}

/**
 * Insert `insertion` relative to `anchor`. Reports instead of throwing when
 * the anchor is gone, and is a no-op when the insertion is already present
 * (so re-running after a partial failure is safe).
 */
async function edit(
  relative: string,
  anchor: string,
  insertion: string,
  where: 'before' | 'after' = 'after',
): Promise<void> {
  const path = `${ROOT}${relative}`
  if (!existsSync(path)) {
    skipped.push(`${relative} — file not found`)
    return
  }
  const original = await Bun.file(path).text()
  if (original.includes(insertion.trim())) return
  if (!original.includes(anchor)) {
    skipped.push(`${relative} — anchor not found: ${JSON.stringify(anchor.slice(0, 60))}`)
    return
  }
  const next =
    where === 'after'
      ? original.replace(anchor, `${anchor}${insertion}`)
      : original.replace(anchor, `${insertion}${anchor}`)
  await Bun.write(path, next)
  if (!edited.includes(relative)) edited.push(relative)
}

/** Insert `line` into an alphabetically sorted block of `export * from` lines. */
async function addSortedExport(relative: string, line: string): Promise<void> {
  const path = `${ROOT}${relative}`
  if (!existsSync(path)) {
    skipped.push(`${relative} — file not found`)
    return
  }
  const original = await Bun.file(path).text()
  if (original.includes(line)) return
  const lines = original.split('\n')
  const isExport = (l: string) => l.startsWith("export * from '")
  const lastExport = lines.reduce((acc, l, i) => (isExport(l) ? i : acc), -1)
  if (lastExport === -1) {
    skipped.push(`${relative} — no \`export * from\` block to extend`)
    return
  }
  const target = lines.findIndex((l, i) => isExport(l) && i <= lastExport && l > line)
  lines.splice(target === -1 ? lastExport + 1 : target, 0, line)
  await Bun.write(path, lines.join('\n'))
  if (!edited.includes(relative)) edited.push(relative)
}

// ─── Generated files ────────────────────────────────────────────────────

write(
  `packages/shared/src/schema/${kebab}.ts`,
  `import { z } from 'zod'

// ─── ${Pascal} contract ${'─'.repeat(Math.max(3, 50 - Pascal.length))}
// The cross-app contract for this module — the API validates against these
// and the web infers its types from them, so there is exactly one definition
// of the shape.
//
// SCAFFOLD: \`name\`/\`description\` are placeholders. Replace them with the
// fields this entity actually has, then regenerate the migration.
//
// Classify any field that can hold personal data in docs/Domain.md's PII
// table in the same commit you add it (AGENTS.md > PII access), and give it a
// named accessor in ${kebab}.repo.ts.

export const ${camel}Schema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
})
export type ${Pascal} = z.infer<typeof ${camel}Schema>

// No \`.default()\` on input fields: a default here makes the field required
// in the inferred input type, so the web client can no longer omit it. Apply
// defaults in the DB schema instead. See AGENTS.md > Module pattern.
export const create${Pascal}Input = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(5000).optional(),
})
export type Create${Pascal}Input = z.infer<typeof create${Pascal}Input>

// \`.nullable().optional()\` on description is deliberate: omitted means "leave
// it alone", explicit null means "clear it". The service relies on that
// distinction.
export const update${Pascal}Input = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(5000).nullable().optional(),
})
export type Update${Pascal}Input = z.infer<typeof update${Pascal}Input>

export const list${Pascal}Query = z.object({
  q: z.string().min(1).optional(),
})
export type List${Pascal}Query = z.infer<typeof list${Pascal}Query>
`,
)

write(
  `apps/api/src/db/schema/${snake}.ts`,
  `import { newUuid } from '@app/shared'
import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

// SCAFFOLD: placeholder columns — replace with this entity's real fields,
// then run: bun run db:generate --name create_${snake}_table
export const ${camel} = pgTable(
  '${snake}',
  {
    id: uuid().primaryKey().$defaultFn(newUuid),
    name: text().notNull(),
    description: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    // Soft delete — every read in ${kebab}.repo.ts filters on this being null.
    deletedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index('${snake}_name_idx').on(t.name)],
)

export type ${Pascal}Row = typeof ${camel}.$inferSelect
export type New${Pascal}Row = typeof ${camel}.$inferInsert
`,
)

write(
  `apps/api/src/modules/${kebab}/${kebab}.repo.ts`,
  `import { and, desc, eq, ilike, isNull } from 'drizzle-orm'
import { ${camel} } from '../../db/schema'
import { db } from '../../lib/db'
import { escapeLikeTerm } from '../../lib/like'

// Pure Drizzle queries. No authorization, no audit, no ApiErrors — those
// belong in ${kebab}.service.ts (AGENTS.md > Module pattern).
//
// Any column holding personal data gets its OWN named method here
// (find${Pascal}ByEmail, ...) rather than riding along on a generic filter:
// a named method is greppable, which is what makes the PII boundary
// auditable. Inline db.select() outside this file fails \`bun run rules\`.

export type ${Pascal}ListFilter = {
  q?: string
}

export async function list${PascalPlural}(filter: ${Pascal}ListFilter) {
  const conditions = [
    isNull(${camel}.deletedAt),
    filter.q ? ilike(${camel}.name, \`%\${escapeLikeTerm(filter.q)}%\`) : undefined,
  ].filter((c) => c !== undefined)

  return db
    .select()
    .from(${camel})
    .where(and(...conditions))
    .orderBy(desc(${camel}.createdAt))
}

export async function find${Pascal}ById(id: string) {
  const [row] = await db
    .select()
    .from(${camel})
    .where(and(eq(${camel}.id, id), isNull(${camel}.deletedAt)))
    .limit(1)
  return row
}

export async function create${Pascal}(values: {
  name: string
  description?: string | null
}) {
  const [row] = await db.insert(${camel}).values(values).returning()
  return row
}

export async function update${Pascal}(
  id: string,
  values: { name?: string; description?: string | null },
) {
  const [row] = await db
    .update(${camel})
    .set({ ...values, updatedAt: new Date() })
    .where(and(eq(${camel}.id, id), isNull(${camel}.deletedAt)))
    .returning()
  return row
}

export async function softDelete${Pascal}(id: string) {
  const [row] = await db
    .update(${camel})
    .set({ deletedAt: new Date() })
    .where(and(eq(${camel}.id, id), isNull(${camel}.deletedAt)))
    .returning()
  return row
}
`,
)

write(
  `apps/api/src/modules/${kebab}/${kebab}.service.ts`,
  `import { ApiErrors } from '@app/core-http'
import type { Create${Pascal}Input, List${Pascal}Query, Update${Pascal}Input } from '@app/shared'
import { can, canList, effectiveRole } from '../../authz'
import { recordAudit } from '../../lib/audit'
import * as repo from './${kebab}.repo'

// Business logic: authorize, call repo, emit audit. This is the ONLY layer
// that may call recordAudit() — \`bun run rules\` enforces that.
//
// Every state-changing action emits exactly one audit event, immediately
// after the write succeeds. An action that changes state without one is an
// incomplete feature (AGENTS.md > Audit trail).

export async function list${PascalPlural}(actor: { id: string }, query: List${Pascal}Query) {
  // canList, not can: a list endpoint has no single resource to evaluate a
  // scope predicate against — see the comment on canList in authz/can.ts.
  const { allowed } = await canList(actor, '${kebab}.read')
  if (!allowed) throw ApiErrors.forbidden()
  return repo.list${PascalPlural}(query)
}

export async function get${Pascal}(actor: { id: string }, id: string) {
  const { allowed } = await can(actor, '${kebab}.read')
  if (!allowed) throw ApiErrors.forbidden()
  const row = await repo.find${Pascal}ById(id)
  if (!row) throw ApiErrors.notFound('${Pascal}')
  return row
}

export async function create${Pascal}(actor: { id: string }, input: Create${Pascal}Input) {
  const { allowed, roles } = await can(actor, '${kebab}.create')
  if (!allowed) throw ApiErrors.forbidden()

  const row = await repo.create${Pascal}(input)
  if (!row) throw ApiErrors.internal('Failed to create ${kebab}')

  await recordAudit({
    action: '${kebab}.create',
    entityType: '${kebab}',
    entityId: row.id,
    // The role the action was actually authorized under, not the actor's
    // first role — AGENTS.md > Audit trail.
    actorRole: effectiveRole(roles),
    // Never put raw personal data in here. maskMetadata() masks keys it
    // recognizes by name; pass anything else via piiFields, or leave it out.
    metadata: { name: row.name },
  })
  return row
}

export async function update${Pascal}(
  actor: { id: string },
  id: string,
  input: Update${Pascal}Input,
) {
  const { allowed, roles } = await can(actor, '${kebab}.update')
  if (!allowed) throw ApiErrors.forbidden()

  const existing = await repo.find${Pascal}ById(id)
  if (!existing) throw ApiErrors.notFound('${Pascal}')

  const row = await repo.update${Pascal}(id, input)
  if (!row) throw ApiErrors.notFound('${Pascal}')

  await recordAudit({
    action: '${kebab}.update',
    entityType: '${kebab}',
    entityId: row.id,
    actorRole: effectiveRole(roles),
    metadata: { fields: Object.keys(input) },
  })
  return row
}

export async function delete${Pascal}(actor: { id: string }, id: string) {
  const { allowed, roles } = await can(actor, '${kebab}.delete')
  if (!allowed) throw ApiErrors.forbidden()

  const row = await repo.softDelete${Pascal}(id)
  if (!row) throw ApiErrors.notFound('${Pascal}')

  await recordAudit({
    action: '${kebab}.delete',
    entityType: '${kebab}',
    entityId: row.id,
    actorRole: effectiveRole(roles),
  })
}
`,
)

write(
  `apps/api/src/modules/${kebab}/${kebab}.routes.ts`,
  `import { type AuthVariables, requireAuth } from '@app/core-http'
import {
  create${Pascal}Input,
  idParamSchema,
  list${Pascal}Query,
  update${Pascal}Input,
} from '@app/shared'
import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import type { AuthSession, AuthUser } from '../../lib/auth'
import * as service from './${kebab}.service'

// Transport only: validate input, delegate to the service, shape the
// response. No business logic, no db access, and no Problem payloads built
// by hand — services throw ApiErrors.* and the central error handler renders
// RFC 7807 (AGENTS.md > Module pattern).
export const ${camel}Routes = new Hono<{ Variables: AuthVariables<AuthUser, AuthSession> }>()
  .use('*', requireAuth<AuthUser, AuthSession>())
  .get('/', zValidator('query', list${Pascal}Query), async (c) => {
    // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
    const user = c.get('user')!
    const rows = await service.list${PascalPlural}({ id: user.id }, c.req.valid('query'))
    return c.json({ items: rows })
  })
  .get('/:id', zValidator('param', idParamSchema), async (c) => {
    // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
    const user = c.get('user')!
    const row = await service.get${Pascal}({ id: user.id }, c.req.valid('param').id)
    return c.json(row)
  })
  .post('/', zValidator('json', create${Pascal}Input), async (c) => {
    // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
    const user = c.get('user')!
    const row = await service.create${Pascal}({ id: user.id }, c.req.valid('json'))
    return c.json(row, 201)
  })
  .patch(
    '/:id',
    zValidator('param', idParamSchema),
    zValidator('json', update${Pascal}Input),
    async (c) => {
      // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
      const user = c.get('user')!
      const row = await service.update${Pascal}(
        { id: user.id },
        c.req.valid('param').id,
        c.req.valid('json'),
      )
      return c.json(row)
    },
  )
  .delete('/:id', zValidator('param', idParamSchema), async (c) => {
    // biome-ignore lint/style/noNonNullAssertion: requireAuth() already 401s when user is null
    const user = c.get('user')!
    await service.delete${Pascal}({ id: user.id }, c.req.valid('param').id)
    return c.body(null, 204)
  })
`,
)

write(
  `apps/web/src/modules/${kebab}/${kebab}.queries.ts`,
  `import type {
  Create${Pascal}Input,
  ListEnvelope,
  ${Pascal},
  Update${Pascal}Input,
} from '@app/shared'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'

const ${camelPlural}Key = ['${kebabPlural}'] as const
const ${camel}Key = (id: string) => ['${kebabPlural}', 'detail', id] as const

// Asserts the shared type after a runtime res.ok check rather than relying on
// Hono RPC's response union, which doesn't narrow cleanly in practice. Same
// pattern as the example modules — see task.queries.ts.
async function getJson<T>(resOrPromise: Response | Promise<Response>): Promise<T> {
  const res = await resOrPromise
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.detail ?? body?.title ?? \`Request failed (\${res.status})\`)
  }
  return res.json() as Promise<T>
}

export function use${PascalPlural}(filter: { q?: string } = {}) {
  return useQuery({
    queryKey: [...${camelPlural}Key, filter],
    queryFn: async () => {
      const body = await getJson<ListEnvelope<${Pascal}>>(
        ${rpc}.$get({ query: { q: filter.q } }),
      )
      return body.items
    },
  })
}

export function use${Pascal}(id: string) {
  return useQuery({
    queryKey: ${camel}Key(id),
    queryFn: () => getJson<${Pascal}>(${rpcById}.$get({ param: { id } })),
    enabled: !!id,
  })
}

export function useCreate${Pascal}() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: Create${Pascal}Input) =>
      getJson<${Pascal}>(${rpc}.$post({ json: input })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ${camelPlural}Key }),
  })
}

export function useUpdate${Pascal}() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Update${Pascal}Input }) =>
      getJson<${Pascal}>(${rpcById}.$patch({ param: { id }, json: input })),
    onSuccess: (_data, { id }) => {
      queryClient.invalidateQueries({ queryKey: ${camelPlural}Key })
      queryClient.invalidateQueries({ queryKey: ${camel}Key(id) })
    },
  })
}

export function useDelete${Pascal}() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await ${rpcById}.$delete({ param: { id } })
      if (!res.ok) throw new Error(\`Request failed (\${res.status})\`)
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ${camelPlural}Key }),
  })
}
`,
)

write(
  `apps/web/src/modules/${kebab}/pages/${kebabPlural}-page.tsx`,
  `import { use${PascalPlural} } from '../${kebab}.queries'

// SCAFFOLD: a deliberately plain list. Build the real UI on top — see
// apps/web/src/modules/project/pages/ for a worked example with filters,
// a create dialog, and empty states.
export function ${PascalPlural}Page() {
  const { data, isPending, error } = use${PascalPlural}()

  if (isPending) return <p className="text-sm text-ink-faint">Loading…</p>
  if (error) return <p className="text-sm text-rust">{error.message}</p>

  return (
    <div>
      <h1 className="font-display text-2xl italic text-ink">${labelPlural}</h1>

      {data.length === 0 ? (
        <p className="mt-6 text-sm text-ink-faint">No ${labelPlural.toLowerCase()} yet.</p>
      ) : (
        <ul className="mt-6 divide-y divide-sand rounded-lg border border-sand bg-surface">
          {data.map((row) => (
            <li key={row.id} className="px-4 py-3">
              <p className="text-sm font-medium text-ink">{row.name}</p>
              {row.description && (
                <p className="mt-0.5 text-sm text-ink-soft">{row.description}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
`,
)

// ─── Edits to shared files ──────────────────────────────────────────────

await addSortedExport('packages/shared/src/schema/index.ts', `export * from './${kebab}'`)
await addSortedExport('apps/api/src/db/schema/index.ts', `export * from './${snake}'`)

// Permission matrix: the ActionCode union, then the rules. The `satisfies`
// assertion means a missing rule is a type error, so both halves must land.
await edit(
  'apps/api/src/authz/matrix.ts',
  'export type ActionCode =\n',
  `  | '${kebab}.create'
  | '${kebab}.read'
  | '${kebab}.update'
  | '${kebab}.delete'
`,
)
await edit(
  'apps/api/src/authz/matrix.ts',
  'export const PERMISSION_MATRIX = {\n',
  `  // SCAFFOLD: review these. 'role_only' means holding the role is enough;
  // 'owner_own' restricts to the actor's own rows and needs the service to
  // pass a resource. See docs/Domain.md > Authorization matrix.
  '${kebab}.create': { member: 'role_only' },
  '${kebab}.read': { member: 'role_only', viewer: 'role_only' },
  '${kebab}.update': { member: 'role_only' },
  '${kebab}.delete': { member: 'owner_own' },
`,
)

// Audit taxonomy: action codes + the entity type they reference.
await edit(
  'packages/shared/src/schema/audit.ts',
  'export const auditAction = z.enum([\n',
  `  '${kebab}.create',
  '${kebab}.update',
  '${kebab}.delete',
`,
)
await edit(
  'packages/shared/src/schema/audit.ts',
  'export const auditEntityType = z.enum([',
  `'${kebab}', `,
)

// API route mount — forgetting this 404s the whole module with no other sign.
await edit(
  'apps/api/src/app.ts',
  "import { auditRoutes } from './modules/audit/audit.routes'\n",
  `import { ${camel}Routes } from './modules/${kebab}/${kebab}.routes'\n`,
)
await edit(
  'apps/api/src/app.ts',
  "  .route('/audit', auditRoutes)",
  `\n  .route('/${kebabPlural}', ${camel}Routes)`,
)

// Web route + nav — same silent-failure risk.
await edit(
  'apps/web/src/router/routes.tsx',
  "import { LoginPage } from '@/pages/login'",
  `import { ${PascalPlural}Page } from '@/modules/${kebab}/pages/${kebabPlural}-page'\n`,
  'before',
)
await edit(
  'apps/web/src/router/routes.tsx',
  '// Pathless — hosts the settings sub-nav',
  `const ${camelPlural}Route = createRoute({
  getParentRoute: () => appLayoutRoute,
  path: '/app/${kebabPlural}',
  component: ${PascalPlural}Page,
})

`,
  'before',
)
await edit(
  'apps/web/src/router/routes.tsx',
  '    settingsLayoutRoute.addChildren(',
  `    ${camelPlural}Route,\n`,
  'before',
)
await edit(
  'apps/web/src/components/app-shell.tsx',
  'const NAV_ENTRIES: NavEntry[] = [\n',
  `  // SCAFFOLD: pick a real icon from lucide-react and import it above.
  { to: '/app/${kebabPlural}', label: '${labelPlural}', icon: FolderKanban },
`,
)

// ─── Format ─────────────────────────────────────────────────────────────

// Hand the result to Biome rather than trying to match its formatter by hand
// in the templates above — the templates would drift the first time a Biome
// setting changed. This also sorts the imports the edits above inserted, so
// `bun run check` is clean on a fresh scaffold.
const touched = [...created, ...edited]
if (touched.length > 0) {
  const fmt = Bun.spawn(
    ['bunx', 'biome', 'check', '--write', '--no-errors-on-unmatched', ...touched],
    { cwd: ROOT, stdout: 'ignore', stderr: 'ignore' },
  )
  if ((await fmt.exited) !== 0) {
    skipped.push('biome check --write reported problems — run `bun run lint` to see them')
  }
}

// ─── Report ─────────────────────────────────────────────────────────────

const line = '─'.repeat(64)
console.log(`\n${line}\nScaffolded module: ${kebab}\n${line}`)

if (created.length) console.log(`\nCreated:\n${created.map((f) => `  + ${f}`).join('\n')}`)
if (edited.length) console.log(`\nWired into:\n${edited.map((f) => `  ~ ${f}`).join('\n')}`)
if (skipped.length) {
  console.log(`\nNOT applied — do these by hand:\n${skipped.map((f) => `  ! ${f}`).join('\n')}`)
}

console.log(`
Left to you, on purpose — these need judgment, not a template:

  1. Fields. ${names.kebab}'s columns are placeholders (name, description).
     Replace them in packages/shared/src/schema/${kebab}.ts and
     apps/api/src/db/schema/${snake}.ts, keeping the two in step.
  2. Migration:  bun run db:generate --name create_${snake}_table
  3. Access rules. The matrix rows are a guess (member writes, viewer reads,
     owner-only delete). Confirm against docs/Domain.md > Authorization
     matrix, and record the decision there.
  4. PII. If any field can hold personal data, classify it in docs/Domain.md's
     table and give it a named accessor in ${kebab}.repo.ts.
  5. Tests. Unit-test pure logic in ${kebab}.service.test.ts once there is
     any; route + DB behaviour belongs in apps/api/test/integration/.
  6. Nav icon in apps/web/src/components/app-shell.tsx (currently reusing
     FolderKanban).

Then:  bun run check

Full walkthrough and the reasoning behind each rule:
  docs/workflows/new-module.md
`)
