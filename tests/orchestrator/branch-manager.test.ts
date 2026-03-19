import { describe, it, expect } from 'vitest'
import { BranchManager } from '@/lib/orchestrator/branch-manager'

describe('BranchManager', () => {
  it('generates feature branch name', () => {
    const m = new BranchManager()
    expect(m.getBranchName('SR-001')).toBe('feature/SR-001')
    expect(m.getBranchName('AR-003')).toBe('feature/AR-003')
  })
  it('tracks active branches', () => {
    const m = new BranchManager()
    m.create('SR-001', 'agent-a')
    m.create('SR-002', 'agent-b')
    expect(m.getActive()).toHaveLength(2)
  })
  it('marks branch as merged', () => {
    const m = new BranchManager()
    m.create('SR-001', 'agent-a')
    m.markMerged('SR-001')
    expect(m.getActive()).toHaveLength(0)
    expect(m.getMerged()).toHaveLength(1)
  })
  it('returns branch status', () => {
    const m = new BranchManager()
    m.create('SR-001', 'agent-a')
    expect(m.getStatus('SR-001')).toBe('active')
    m.markMerged('SR-001')
    expect(m.getStatus('SR-001')).toBe('merged')
    expect(m.getStatus('SR-999')).toBe('unknown')
  })
})
