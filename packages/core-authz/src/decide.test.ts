import { describe, expect, it } from 'bun:test'
import { decideAccess, type PermissionMatrix } from './decide'

// Pure tests against a small fixture matrix — three roles, four scope
// predicates — exercising every branch decideAccess can take. Real apps
// supply their own matrix (see AGENTS.md > Authorization); this fixture
// exists only to make the engine's behavior observable in isolation.

type Role = 'admin' | 'member' | 'viewer'
type Action = 'item.create' | 'item.read' | 'item.publish' | 'form.submit'

const PUBLIC_ACTIONS = new Set<Action>(['form.submit'])
const BYPASS_ROLES = new Set<Role>(['admin'])

const MATRIX: PermissionMatrix<Action, Role> = {
  'item.create': { member: 'role_only' },
  'item.read': { member: 'owner_scope', viewer: 'role_only' },
  'item.publish': { member: 'owner_scope' },
}

function alwaysFalse(): boolean {
  return false
}
function alwaysTrue(): boolean {
  return true
}
function predicateAllows(...allow: string[]) {
  const set = new Set(allow)
  return (p: string) => set.has(p)
}

function decide(args: {
  roles: Role[]
  action: Action
  checkPredicate: (predicate: string, role: Role) => boolean
}) {
  return decideAccess({
    ...args,
    matrix: MATRIX,
    publicActions: PUBLIC_ACTIONS,
    bypassRoles: BYPASS_ROLES,
  })
}

describe('decideAccess · public actions', () => {
  it('allows a public action even with no roles', () => {
    expect(decide({ roles: [], action: 'form.submit', checkPredicate: alwaysFalse })).toBe(true)
  })
})

describe('decideAccess · bypass roles', () => {
  it('allows any role-bound action for a bypass role, regardless of predicate', () => {
    expect(decide({ roles: ['admin'], action: 'item.publish', checkPredicate: alwaysFalse })).toBe(
      true,
    )
  })

  it('still requires a role — empty roles are denied even for an action with no matrix entry', () => {
    expect(decide({ roles: [], action: 'item.create', checkPredicate: alwaysTrue })).toBe(false)
  })
})

describe('decideAccess · role_only actions', () => {
  it("member can create when the caller's checkPredicate treats role_only as always-allow", () => {
    // decideAccess has no built-in meaning for any predicate name — 'role_only'
    // means "holding the role suffices" only because the app's checkPredicate
    // implementation says so. A predicate that rejects everything denies here too.
    expect(
      decide({
        roles: ['member'],
        action: 'item.create',
        checkPredicate: predicateAllows('role_only'),
      }),
    ).toBe(true)
    expect(decide({ roles: ['member'], action: 'item.create', checkPredicate: alwaysFalse })).toBe(
      false,
    )
  })

  it('viewer cannot create (no entry in the matrix row for viewer)', () => {
    expect(decide({ roles: ['viewer'], action: 'item.create', checkPredicate: alwaysTrue })).toBe(
      false,
    )
  })
})

describe('decideAccess · scope-bound actions', () => {
  it('member can publish only when owner_scope passes', () => {
    const args = { roles: ['member'] as Role[], action: 'item.publish' as Action }
    expect(decide({ ...args, checkPredicate: predicateAllows('owner_scope') })).toBe(true)
    expect(decide({ ...args, checkPredicate: alwaysFalse })).toBe(false)
  })
})

describe('decideAccess · multi-role users', () => {
  it('grants if any held role grants', () => {
    // viewer alone can read via role_only.
    expect(
      decide({
        roles: ['viewer'],
        action: 'item.read',
        checkPredicate: predicateAllows('role_only'),
      }),
    ).toBe(true)
    // member alone needs owner_scope to read, and lacks it here.
    expect(decide({ roles: ['member'], action: 'item.read', checkPredicate: alwaysFalse })).toBe(
      false,
    )
    // holding both roles grants via viewer's role_only even though member's fails.
    expect(
      decide({
        roles: ['member', 'viewer'],
        action: 'item.read',
        checkPredicate: predicateAllows('role_only'),
      }),
    ).toBe(true)
  })
})

describe('decideAccess · denied paths', () => {
  it('denies an action entirely absent from the matrix', () => {
    expect(
      decideAccess({
        roles: ['member'],
        action: 'item.read',
        matrix: {},
        checkPredicate: alwaysTrue,
      }),
    ).toBe(false)
  })

  it('omitting publicActions/bypassRoles defaults to "nothing is public, nothing bypasses"', () => {
    expect(
      decideAccess({
        roles: [],
        action: 'item.create',
        matrix: MATRIX,
        checkPredicate: alwaysTrue,
      }),
    ).toBe(false)
  })
})
