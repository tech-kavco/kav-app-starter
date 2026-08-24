import { describe, expect, it } from 'bun:test'
import type { auditEvent } from './audit-event'
import { runWithAuditContext } from './context'
import { createAuditRecorder } from './record'

// Fake db satisfying the AuditDb structural type — no Postgres required.
// Captures inserted rows so we can assert on what recordAudit actually sends.
function fakeDb() {
  const rows: Record<string, unknown>[] = []
  return {
    rows,
    insert: (_table: typeof auditEvent) => ({
      values: async (v: Record<string, unknown> | Record<string, unknown>[]) => {
        rows.push(...(Array.isArray(v) ? v : [v]))
      },
    }),
  }
}

describe('createAuditRecorder · recordAudit', () => {
  it('inserts one row with masked metadata', async () => {
    const db = fakeDb()
    const { recordAudit } = createAuditRecorder(db)
    await recordAudit({
      action: 'task.create',
      entityType: 'task',
      entityId: 'abc',
      metadata: { email: 'alex@b.com' },
    })
    expect(db.rows).toHaveLength(1)
    expect(db.rows[0]?.action).toBe('task.create')
    expect(db.rows[0]?.metadata).toEqual({ email: 'alXX@b.com' })
  })

  it('pulls actorUserId/requestId from the audit context when not passed explicitly', async () => {
    const db = fakeDb()
    const { recordAudit } = createAuditRecorder(db)
    await runWithAuditContext(
      { actorUserId: 'user-1', clientIp: '1.2.3.4', clientUserAgent: 'ua', requestId: 'req-1' },
      () => recordAudit({ action: 'task.delete', entityType: 'task' }),
    )
    expect(db.rows[0]?.actorUserId).toBe('user-1')
    expect(db.rows[0]?.requestId).toBe('req-1')
  })

  it('an explicit actorUserId overrides the audit context', async () => {
    const db = fakeDb()
    const { recordAudit } = createAuditRecorder(db)
    await runWithAuditContext(
      { actorUserId: 'user-1', clientIp: null, clientUserAgent: null, requestId: null },
      () => recordAudit({ action: 'task.delete', entityType: 'task', actorUserId: 'admin-1' }),
    )
    expect(db.rows[0]?.actorUserId).toBe('admin-1')
  })

  it('logs and swallows insert failures rather than throwing', async () => {
    let logged: unknown = null
    const db = {
      insert: (_table: typeof auditEvent) => ({
        values: async () => {
          throw new Error('db down')
        },
      }),
    }
    const { recordAudit } = createAuditRecorder(db, {
      onError: (err) => {
        logged = err
      },
    })
    await expect(
      recordAudit({ action: 'task.create', entityType: 'task' }),
    ).resolves.toBeUndefined()
    expect(logged).toBeInstanceOf(Error)
  })
})

describe('createAuditRecorder · recordAuditBulk', () => {
  it('no-ops on empty input', async () => {
    const db = fakeDb()
    const { recordAuditBulk } = createAuditRecorder(db)
    await recordAuditBulk([])
    expect(db.rows).toHaveLength(0)
  })

  it('inserts every row in a single call', async () => {
    const db = fakeDb()
    const { recordAuditBulk } = createAuditRecorder(db)
    await recordAuditBulk([
      { action: 'task.create', entityType: 'task', entityId: '1' },
      { action: 'task.create', entityType: 'task', entityId: '2' },
    ])
    expect(db.rows).toHaveLength(2)
    expect(db.rows.map((r) => r.entityId)).toEqual(['1', '2'])
  })
})
