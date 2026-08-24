import { describe, expect, it } from 'bun:test'
import { assertSubtaskDepth } from './task.service'

// Pure tests for the one-level sub-task invariant — see AGENTS.md > Module
// pattern. Full authorization/persistence behavior is exercised by the
// integration suite (Postgres-backed) rather than here — see
// docs/Harness.md.
describe('assertSubtaskDepth', () => {
  it('allows a top-level parent with no children of its own', () => {
    expect(() => assertSubtaskDepth({ parentTaskId: null }, false)).not.toThrow()
  })

  it('rejects a proposed parent that is itself a sub-task', () => {
    expect(() => assertSubtaskDepth({ parentTaskId: 'some-parent-id' }, false)).toThrow()
  })

  it('rejects converting a task that already has children into a sub-task', () => {
    expect(() => assertSubtaskDepth({ parentTaskId: null }, true)).toThrow()
  })

  it('rejects when both directions of the invariant are violated', () => {
    expect(() => assertSubtaskDepth({ parentTaskId: 'some-parent-id' }, true)).toThrow()
  })
})
