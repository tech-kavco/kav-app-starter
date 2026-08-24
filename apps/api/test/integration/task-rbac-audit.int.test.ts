import { describe, expect, it } from 'bun:test'
import { and, eq } from 'drizzle-orm'
import { app } from '../../src/app'
import { auditEvent } from '../../src/db/schema'
import { db } from '../../src/lib/db'
import { signUpAndSignIn, uniqueEmail } from './helpers'

// Integration suite — hits a REAL Postgres (via app.request(), no network
// listener) rather than mocking repo/db. It closes the three gaps unit tests
// structurally can't reach: an audit row actually landing, the DB trigger
// actually rejecting a mutation, and RBAC actually enforced through real
// routes for real roles rather than decideAccess() in isolation.
//
// Runs under NODE_ENV=test, which makes resolveDatabaseUrl() (src/lib/db.ts)
// read TEST_DATABASE_URL and throw rather than fall back to DATABASE_URL —
// this suite seeds rows and never tears them down, so it must never reach the
// database `bun run dev` uses. `bun run test:integration:setup` provisions and
// migrates the local one. See docs/Harness.md > Tests.

async function post(path: string, cookie: string, body: unknown) {
  return app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify(body),
  })
}

async function patch(path: string, cookie: string, body: unknown) {
  return app.request(path, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify(body),
  })
}

async function auditRowsFor(entityId: string, action: string) {
  return db
    .select()
    .from(auditEvent)
    .where(
      and(
        eq(auditEvent.entityType, 'task'),
        eq(auditEvent.entityId, entityId),
        eq(auditEvent.action, action),
      ),
    )
}

async function member(label: string) {
  return signUpAndSignIn({
    email: uniqueEmail(label),
    password: 'password123',
    name: `IT ${label}`,
    role: 'member',
  })
}

describe('task RBAC + audit trail (integration)', () => {
  it('member can create a task; viewer and a roleless user cannot', async () => {
    const m = await member('member')
    const viewer = await signUpAndSignIn({
      email: uniqueEmail('viewer'),
      password: 'password123',
      name: 'IT Viewer',
      role: 'viewer',
    })
    const noRole = await signUpAndSignIn({
      email: uniqueEmail('norole'),
      password: 'password123',
      name: 'IT No Role',
    })

    const memberRes = await post('/api/task', m.cookie, { title: 'member task' })
    expect(memberRes.status).toBe(201)

    const viewerRes = await post('/api/task', viewer.cookie, { title: 'viewer task' })
    expect(viewerRes.status).toBe(403)

    const noRoleRes = await post('/api/task', noRole.cookie, { title: 'norole task' })
    expect(noRoleRes.status).toBe(403)
  })

  it('creating a task emits exactly one task.create audit event', async () => {
    const m = await member('audit-member')

    const res = await post('/api/task', m.cookie, { title: 'audited task' })
    expect(res.status).toBe(201)
    const task = (await res.json()) as { id: string }

    const rows = await auditRowsFor(task.id, 'task.create')
    expect(rows).toHaveLength(1)
    expect(rows[0]?.actorUserId).toBe(m.userId)
    expect(rows[0]?.actorRole).toBe('member')
  })

  it("shared visibility: a member CAN read and update another member's task, and it appears in their list", async () => {
    const owner = await member('owner')
    const other = await member('other')

    const createRes = await post('/api/task', owner.cookie, { title: 'shared task' })
    const task = (await createRes.json()) as { id: string }

    const getRes = await app.request(`/api/task/${task.id}`, { headers: { cookie: other.cookie } })
    expect(getRes.status).toBe(200)

    const listRes = await app.request('/api/task', { headers: { cookie: other.cookie } })
    const list = (await listRes.json()) as { items: { id: string }[] }
    expect(list.items.some((t) => t.id === task.id)).toBe(true)

    const updateRes = await patch(`/api/task/${task.id}`, other.cookie, {
      title: 'renamed by other',
    })
    expect(updateRes.status).toBe(200)
  })

  it("owner-only delete: a non-owner member can't delete another member's task, even though they can update it", async () => {
    const owner = await member('del-owner')
    const other = await member('del-other')

    const createRes = await post('/api/task', owner.cookie, { title: 'delete-guard task' })
    const task = (await createRes.json()) as { id: string }

    const otherDeleteRes = await app.request(`/api/task/${task.id}`, {
      method: 'DELETE',
      headers: { cookie: other.cookie },
    })
    expect(otherDeleteRes.status).toBe(403)

    const ownerDeleteRes = await app.request(`/api/task/${task.id}`, {
      method: 'DELETE',
      headers: { cookie: owner.cookie },
    })
    expect(ownerDeleteRes.status).toBe(204)
  })

  it('status transitions are free: todo -> done -> todo both succeed, each emitting one audit event', async () => {
    const m = await member('status')
    const createRes = await post('/api/task', m.cookie, { title: 'status task' })
    const task = (await createRes.json()) as { id: string }

    const toDone = await post(`/api/task/${task.id}/status`, m.cookie, { status: 'done' })
    expect(toDone.status).toBe(200)

    const backToTodo = await post(`/api/task/${task.id}/status`, m.cookie, { status: 'todo' })
    expect(backToTodo.status).toBe(200)

    const rows = await auditRowsFor(task.id, 'task.status_change')
    expect(rows).toHaveLength(2)
  })

  it('sub-task depth: a sub-task of a sub-task is rejected with 409', async () => {
    const m = await member('depth')
    const topRes = await post('/api/task', m.cookie, { title: 'top' })
    const top = (await topRes.json()) as { id: string }

    const childRes = await post('/api/task', m.cookie, { title: 'child', parentTaskId: top.id })
    expect(childRes.status).toBe(201)
    const child = (await childRes.json()) as { id: string }

    const grandchildRes = await post('/api/task', m.cookie, {
      title: 'grandchild',
      parentTaskId: child.id,
    })
    expect(grandchildRes.status).toBe(409)
  })

  it('move: a pure reorder (no status change) emits no audit event; a move that changes status emits one', async () => {
    const m = await member('move')
    const aRes = await post('/api/task', m.cookie, { title: 'card A' })
    const bRes = await post('/api/task', m.cookie, { title: 'card B' })
    const a = (await aRes.json()) as { id: string }
    const b = (await bRes.json()) as { id: string }

    // Reorder within the same (default) status — no status field sent.
    const reorderRes = await patch(`/api/task/${a.id}/move`, m.cookie, { nextTaskId: b.id })
    expect(reorderRes.status).toBe(200)
    expect((await auditRowsFor(a.id, 'task.status_change')).length).toBe(0)

    // Move into a different column — should audit exactly once.
    const moveRes = await patch(`/api/task/${a.id}/move`, m.cookie, { status: 'in_progress' })
    expect(moveRes.status).toBe(200)
    expect((await auditRowsFor(a.id, 'task.status_change')).length).toBe(1)
  })

  it('audit_event rejects UPDATE and DELETE at the DB level, even against a real row', async () => {
    const m = await member('immutable')
    const createRes = await post('/api/task', m.cookie, { title: 'immutable-check task' })
    const task = (await createRes.json()) as { id: string }

    const [row] = await auditRowsFor(task.id, 'task.create')
    expect(row).toBeDefined()

    // Drizzle's query builder is thenable but not a real Promise instance,
    // so bun:test's `.rejects` (which checks `instanceof Promise`) doesn't
    // recognize it — assert via try/catch instead. The postgres driver's
    // "append-only" detail lands on a wrapped .cause, not the top-level
    // Drizzle "Failed query" message, so walk the cause chain.
    function causeChainText(err: unknown): string {
      const parts: string[] = []
      let current: unknown = err
      while (current instanceof Error) {
        parts.push(current.message)
        current = current.cause
      }
      return parts.join(' | ')
    }

    let updateError: unknown
    try {
      await db
        .update(auditEvent)
        .set({ action: 'tampered' })
        .where(eq(auditEvent.id, row?.id as string))
    } catch (err) {
      updateError = err
    }
    expect(causeChainText(updateError)).toMatch(/append-only/)

    let deleteError: unknown
    try {
      await db.delete(auditEvent).where(eq(auditEvent.id, row?.id as string))
    } catch (err) {
      deleteError = err
    }
    expect(causeChainText(deleteError)).toMatch(/append-only/)
  })

  it('GET /audit resolves the entity through its owning service — 403 for a roleless user, 200 for a member', async () => {
    const m = await member('audit-read')
    const noRole = await signUpAndSignIn({
      email: uniqueEmail('audit-norole'),
      password: 'password123',
      name: 'IT Audit No Role',
    })

    const createRes = await post('/api/task', m.cookie, { title: 'audit-read task' })
    const task = (await createRes.json()) as { id: string }

    const forbiddenRes = await app.request(`/api/audit?entityType=task&entityId=${task.id}`, {
      headers: { cookie: noRole.cookie },
    })
    expect(forbiddenRes.status).toBe(403)

    const okRes = await app.request(`/api/audit?entityType=task&entityId=${task.id}`, {
      headers: { cookie: m.cookie },
    })
    expect(okRes.status).toBe(200)
    const body = (await okRes.json()) as { items: { action: string }[] }
    expect(body.items.some((e) => e.action === 'task.create')).toBe(true)
  })

  it('comments: any member can add one (shared visibility), but only the author can delete it', async () => {
    const owner = await member('comment-owner')
    const other = await member('comment-other')

    const createRes = await post('/api/task', owner.cookie, { title: 'comment task' })
    const task = (await createRes.json()) as { id: string }

    const commentRes = await post(`/api/task/${task.id}/comments`, other.cookie, {
      body: 'Looks good to me.',
    })
    expect(commentRes.status).toBe(201)
    const comment = (await commentRes.json()) as { id: string }

    const listRes = await app.request(`/api/task/${task.id}/comments`, {
      headers: { cookie: owner.cookie },
    })
    const list = (await listRes.json()) as { items: { id: string; body: string }[] }
    expect(list.items.some((c) => c.id === comment.id)).toBe(true)

    const wrongDeleteRes = await app.request(`/api/task/comments/${comment.id}`, {
      method: 'DELETE',
      headers: { cookie: owner.cookie },
    })
    expect(wrongDeleteRes.status).toBe(403)

    const rightDeleteRes = await app.request(`/api/task/comments/${comment.id}`, {
      method: 'DELETE',
      headers: { cookie: other.cookie },
    })
    expect(rightDeleteRes.status).toBe(204)

    // A comment audit event lands under the TASK's entityId (so the task's
    // own activity feed finds it), not the comment's own id — see
    // task-comment.service.ts.
    const rows = await auditRowsFor(task.id, 'task.comment.create')
    expect(rows).toHaveLength(1)
  })
})
