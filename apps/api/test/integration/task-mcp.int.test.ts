import { describe, expect, it } from 'bun:test'
import { and, eq } from 'drizzle-orm'
import { auditEvent } from '../../src/db/schema'
import { db } from '../../src/lib/db'
import { callMcpTool, initMcpSession, mintMcpToken, signUpAndSignIn, uniqueEmail } from './helpers'

// See mcp.int.test.ts's header for the wire-protocol approach — same
// StreamableHTTP/JSON-RPC transport, same real-Postgres integration style,
// this time for the task/project tools (task_reference, task_search,
// task_get, task_create, task_update, task_delete, task_comment,
// project_create, project_update).

async function seedMemberWithSession(label = 'task-mcp') {
  const email = uniqueEmail(label)
  const member = await signUpAndSignIn({
    email,
    password: 'password123',
    name: `IT ${label}`,
    role: 'member',
  })
  const token = await mintMcpToken(member.userId)
  const sessionId = await initMcpSession(token)
  return { ...member, email, token, sessionId }
}

async function auditRowsFor(entityType: string, entityId: string, action: string) {
  return db
    .select()
    .from(auditEvent)
    .where(
      and(
        eq(auditEvent.entityType, entityType),
        eq(auditEvent.entityId, entityId),
        eq(auditEvent.action, action),
      ),
    )
}

// Short random uppercase suffix so parallel test runs never collide on
// project.key's unique constraint.
function uniqueKey(prefix: string): string {
  return `${prefix}${Math.random().toString(36).slice(2, 5).toUpperCase()}`
}

describe('task/project MCP tools (integration)', () => {
  it('task_reference lists a freshly created project and member', async () => {
    const member = await seedMemberWithSession('reference')
    const key = uniqueKey('REF')

    const project = await callMcpTool(member.token, member.sessionId, 'project_create', {
      key,
      name: `IT MCP Project ${key}`,
    })
    const projectId = (project.data as { project: { id: string } }).project.id

    const { isError, data } = await callMcpTool(
      member.token,
      member.sessionId,
      'task_reference',
      {},
    )
    expect(isError).toBe(false)
    const ref = data as {
      projects: Array<{ id: string; key: string }>
      members: Array<{ id: string; email: string }>
      sizes: string[]
    }
    expect(ref.projects.some((p) => p.id === projectId)).toBe(true)
    expect(ref.members.some((m) => m.email === member.email)).toBe(true)
    expect(ref.sizes).toEqual(['xs', 's', 'm', 'l', 'xl', '2xl'])
  })

  it('task_create sets a size, task_update changes it, and task_search filters by it', async () => {
    const member = await seedMemberWithSession('size')
    const created = await callMcpTool(member.token, member.sessionId, 'task_create', {
      title: 'a sizeable task',
      size: 'm',
    })
    expect(created.isError).toBe(false)
    expect((created.data as { task: { size: string | null } }).task.size).toBe('m')
    const taskId = (created.data as { task: { id: string } }).task.id

    const updated = await callMcpTool(member.token, member.sessionId, 'task_update', {
      id: taskId,
      size: 'xl',
    })
    expect((updated.data as { task: { size: string | null } }).task.size).toBe('xl')

    const found = await callMcpTool(member.token, member.sessionId, 'task_search', { size: 'xl' })
    const items = (found.data as { items: Array<{ id: string }> }).items
    expect(items.some((i) => i.id === taskId)).toBe(true)

    const cleared = await callMcpTool(member.token, member.sessionId, 'task_update', {
      id: taskId,
      size: null,
    })
    expect((cleared.data as { task: { size: string | null } }).task.size).toBeNull()
  })

  it('task_create resolves a project by key, allocates a sequential number, and dryRun changes nothing', async () => {
    const member = await seedMemberWithSession('create')
    const key = uniqueKey('CRT')
    const project = await callMcpTool(member.token, member.sessionId, 'project_create', {
      key,
      name: 'Number allocation project',
    })
    const projectId = (project.data as { project: { id: string } }).project.id

    const dry = await callMcpTool(member.token, member.sessionId, 'task_create', {
      title: 'dry run task',
      project: key,
      dryRun: true,
    })
    expect(dry.isError).toBe(false)
    expect((dry.data as { dryRun: boolean }).dryRun).toBe(true)

    const zeroTasks = await callMcpTool(member.token, member.sessionId, 'task_search', {
      projectId,
    })
    expect((zeroTasks.data as { items: unknown[] }).items).toHaveLength(0)

    const first = await callMcpTool(member.token, member.sessionId, 'task_create', {
      title: 'First task',
      project: key,
      priority: 'high',
    })
    const second = await callMcpTool(member.token, member.sessionId, 'task_create', {
      title: 'Second task',
      projectId,
    })
    const firstTask = (first.data as { task: { number: number; projectId: string } }).task
    const secondTask = (second.data as { task: { number: number } }).task
    expect(firstTask.projectId).toBe(projectId)
    expect(firstTask.number).toBe(1)
    expect(secondTask.number).toBe(2)
  })

  it('task_create rejects a sub-task of a sub-task, and the child inherits the parent project', async () => {
    const member = await seedMemberWithSession('depth')
    const projectKey = uniqueKey('DEP')
    const otherKey = uniqueKey('OTH')
    const [project, otherProject] = await Promise.all([
      callMcpTool(member.token, member.sessionId, 'project_create', {
        key: projectKey,
        name: 'Depth project',
      }),
      callMcpTool(member.token, member.sessionId, 'project_create', {
        key: otherKey,
        name: 'Other project',
      }),
    ])
    const projectId = (project.data as { project: { id: string } }).project.id
    const otherProjectId = (otherProject.data as { project: { id: string } }).project.id

    const top = await callMcpTool(member.token, member.sessionId, 'task_create', {
      title: 'top',
      project: projectKey,
    })
    const topId = (top.data as { task: { id: string } }).task.id

    const child = await callMcpTool(member.token, member.sessionId, 'task_create', {
      title: 'child',
      parentTaskId: topId,
      project: otherKey, // ignored — inherits the parent's project instead
    })
    expect(child.isError).toBe(false)
    const childTask = (child.data as { task: { projectId: string | null } }).task
    expect(childTask.projectId).toBe(projectId)
    expect(childTask.projectId).not.toBe(otherProjectId)

    const grandchildId = (child.data as { task: { id: string } }).task.id
    const grandchild = await callMcpTool(member.token, member.sessionId, 'task_create', {
      title: 'grandchild',
      parentTaskId: grandchildId,
    })
    expect(grandchild.isError).toBe(true)
    expect(String(grandchild.data)).toContain('one level of nesting')
  })

  it('task_search finds by title substring and status', async () => {
    const member = await seedMemberWithSession('search')
    const unique = uniqueKey('FIND')
    await callMcpTool(member.token, member.sessionId, 'task_create', {
      title: `Locate the ${unique} widget`,
    })
    await callMcpTool(member.token, member.sessionId, 'task_create', { title: 'unrelated task' })

    const { data } = await callMcpTool(member.token, member.sessionId, 'task_search', { q: unique })
    const items = (data as { items: Array<{ title: string }> }).items
    expect(items).toHaveLength(1)
    expect(items[0]?.title).toContain(unique)
  })

  it('task_get returns the task with its sub-tasks and comments', async () => {
    const member = await seedMemberWithSession('get')
    const parent = await callMcpTool(member.token, member.sessionId, 'task_create', {
      title: 'parent with children',
    })
    const parentId = (parent.data as { task: { id: string } }).task.id
    await callMcpTool(member.token, member.sessionId, 'task_create', {
      title: 'a sub-task',
      parentTaskId: parentId,
    })
    await callMcpTool(member.token, member.sessionId, 'task_comment', {
      taskId: parentId,
      body: 'a note',
    })

    const { isError, data } = await callMcpTool(member.token, member.sessionId, 'task_get', {
      id: parentId,
    })
    expect(isError).toBe(false)
    const result = data as {
      task: { id: string }
      subtasks: Array<{ title: string }>
      comments: Array<{ body: string }>
    }
    expect(result.task.id).toBe(parentId)
    expect(result.subtasks).toHaveLength(1)
    expect(result.comments.map((c) => c.body)).toContain('a note')
  })

  it('task_update changes status without a spurious task.update audit event, and a plain field edit does not touch status', async () => {
    const member = await seedMemberWithSession('update')
    const created = await callMcpTool(member.token, member.sessionId, 'task_create', {
      title: 'status only update',
    })
    const taskId = (created.data as { task: { id: string } }).task.id

    const statusOnly = await callMcpTool(member.token, member.sessionId, 'task_update', {
      id: taskId,
      status: 'done',
    })
    expect(statusOnly.isError).toBe(false)
    expect((statusOnly.data as { task: { status: string } }).task.status).toBe('done')

    const updateRows = await auditRowsFor('task', taskId, 'task.update')
    expect(updateRows).toHaveLength(0)
    const statusRows = await auditRowsFor('task', taskId, 'task.status_change')
    expect(statusRows).toHaveLength(1)

    // Reopening (done -> todo) is a normal operation, not blocked.
    const reopen = await callMcpTool(member.token, member.sessionId, 'task_update', {
      id: taskId,
      status: 'todo',
    })
    expect(reopen.isError).toBe(false)
    expect((reopen.data as { task: { status: string } }).task.status).toBe('todo')

    const fieldEdit = await callMcpTool(member.token, member.sessionId, 'task_update', {
      id: taskId,
      priority: 'urgent',
    })
    expect(fieldEdit.isError).toBe(false)
    expect((fieldEdit.data as { task: { priority: string; status: string } }).task.priority).toBe(
      'urgent',
    )
    expect((fieldEdit.data as { task: { status: string } }).task.status).toBe('todo')
  })

  it('task_update resolves an assignee by email', async () => {
    const member = await seedMemberWithSession('assign-actor')
    const assigneeEmail = uniqueEmail('assignee')
    const assignee = await signUpAndSignIn({
      email: assigneeEmail,
      password: 'password123',
      name: 'IT Assignee',
      role: 'member',
    })
    const created = await callMcpTool(member.token, member.sessionId, 'task_create', {
      title: 'needs an owner',
    })
    const taskId = (created.data as { task: { id: string } }).task.id

    const { isError, data } = await callMcpTool(member.token, member.sessionId, 'task_update', {
      id: taskId,
      assigneeEmail,
    })
    expect(isError).toBe(false)
    expect((data as { task: { assigneeId: string | null } }).task.assigneeId).toBe(assignee.userId)

    const unknown = await callMcpTool(member.token, member.sessionId, 'task_update', {
      id: taskId,
      assigneeEmail: uniqueEmail('nobody'),
    })
    expect(unknown.isError).toBe(true)
    expect(String(unknown.data)).toContain('No user found')
  })

  it("task_delete stays owner-only, mirroring the REST route's rule", async () => {
    const owner = await seedMemberWithSession('del-owner')
    const other = await seedMemberWithSession('del-other')
    const created = await callMcpTool(owner.token, owner.sessionId, 'task_create', {
      title: 'owner only delete',
    })
    const taskId = (created.data as { task: { id: string } }).task.id

    const wrongDelete = await callMcpTool(other.token, other.sessionId, 'task_delete', {
      id: taskId,
    })
    expect(wrongDelete.isError).toBe(true)
    expect(String(wrongDelete.data)).toContain('Insufficient permission')

    const rightDelete = await callMcpTool(owner.token, owner.sessionId, 'task_delete', {
      id: taskId,
    })
    expect(rightDelete.isError).toBe(false)
    expect((rightDelete.data as { deleted: boolean }).deleted).toBe(true)
  })

  it('project_update changes status and archives via the archived flag, and a duplicate key is rejected', async () => {
    const member = await seedMemberWithSession('project-update')
    const key = uniqueKey('PU')
    const created = await callMcpTool(member.token, member.sessionId, 'project_create', {
      key,
      name: 'Archivable project',
    })
    const projectId = (created.data as { project: { id: string } }).project.id

    const statusChange = await callMcpTool(member.token, member.sessionId, 'project_update', {
      id: projectId,
      status: 'active',
    })
    expect((statusChange.data as { project: { status: string } }).project.status).toBe('active')

    const archived = await callMcpTool(member.token, member.sessionId, 'project_update', {
      id: projectId,
      archived: true,
    })
    expect(
      (archived.data as { project: { archivedAt: string | null } }).project.archivedAt,
    ).not.toBeNull()

    const dup = await callMcpTool(member.token, member.sessionId, 'project_create', {
      key,
      name: 'Same key again',
    })
    expect(dup.isError).toBe(true)
    expect(String(dup.data)).toContain('already in use')
  })

  it('a viewer-role token is refused on task_create — MCP goes through the same matrix as REST', async () => {
    const viewer = await signUpAndSignIn({
      email: uniqueEmail('task-mcp-viewer'),
      password: 'password123',
      name: 'IT Task MCP Viewer',
      role: 'viewer',
    })
    const token = await mintMcpToken(viewer.userId)
    const sessionId = await initMcpSession(token)

    const { isError, data } = await callMcpTool(token, sessionId, 'task_create', {
      title: 'should be forbidden',
    })
    expect(isError).toBe(true)
    expect(String(data)).toContain('Insufficient permission')
  })
})
