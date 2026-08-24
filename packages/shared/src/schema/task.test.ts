import { describe, expect, it } from 'bun:test'
import {
  createTaskInput,
  PRIORITY_RANK,
  STATUS_ORDER,
  taskPriority,
  taskSize,
  taskStatus,
} from './task'

describe('STATUS_ORDER', () => {
  it('lists every status exactly once', () => {
    expect([...STATUS_ORDER].sort()).toEqual([...taskStatus.options].sort())
  })
})

describe('PRIORITY_RANK', () => {
  it('ranks every priority exactly once', () => {
    for (const priority of taskPriority.options) {
      expect(PRIORITY_RANK[priority]).toBeDefined()
    }
    const ranks = Object.values(PRIORITY_RANK)
    expect(new Set(ranks).size).toBe(ranks.length)
  })

  it('ranks urgent first and none last', () => {
    const sorted = [...taskPriority.options].sort((a, b) => PRIORITY_RANK[a] - PRIORITY_RANK[b])
    expect(sorted[0]).toBe('urgent')
    expect(sorted.at(-1)).toBe('none')
  })
})

describe('createTaskInput', () => {
  it('accepts a minimal payload (only title)', () => {
    expect(createTaskInput.safeParse({ title: 'A task' }).success).toBe(true)
  })

  it('rejects an empty title', () => {
    expect(createTaskInput.safeParse({ title: '' }).success).toBe(false)
  })

  it('rejects a malformed contactEmail', () => {
    expect(createTaskInput.safeParse({ title: 'x', contactEmail: 'not-an-email' }).success).toBe(
      false,
    )
  })

  it('accepts every documented priority', () => {
    for (const priority of taskPriority.options) {
      expect(createTaskInput.safeParse({ title: 'x', priority }).success).toBe(true)
    }
  })

  it('rejects an unrecognized priority', () => {
    expect(createTaskInput.safeParse({ title: 'x', priority: 'critical' }).success).toBe(false)
  })

  it('accepts every documented size, and omitting size entirely', () => {
    for (const size of taskSize.options) {
      expect(createTaskInput.safeParse({ title: 'x', size }).success).toBe(true)
    }
    expect(createTaskInput.safeParse({ title: 'x' }).success).toBe(true)
  })

  it('rejects an unrecognized size', () => {
    expect(createTaskInput.safeParse({ title: 'x', size: 'xxl' }).success).toBe(false)
  })
})
