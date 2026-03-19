import { describe, it, expect } from 'vitest'
import { CrossWorkflowTracker } from '@/lib/orchestrator/cross-workflow'

describe('CrossWorkflowTracker', () => {
  it('registers dependency', () => {
    const t = new CrossWorkflowTracker(); t.addDependency('service-b', 'service-a')
    expect(t.getDependencies('service-b')).toEqual(['service-a'])
  })
  it('checks if blocked', () => {
    const t = new CrossWorkflowTracker(); t.addDependency('service-b', 'service-a')
    expect(t.isBlocked('service-b')).toBe(true); t.markCompleted('service-a'); expect(t.isBlocked('service-b')).toBe(false)
  })
  it('handles diamond dependencies', () => {
    const t = new CrossWorkflowTracker(); t.addDependency('gw', 'user'); t.addDependency('gw', 'chat')
    expect(t.isBlocked('gw')).toBe(true); t.markCompleted('user'); expect(t.isBlocked('gw')).toBe(true); t.markCompleted('chat'); expect(t.isBlocked('gw')).toBe(false)
  })
  it('finds affected by change', () => {
    const t = new CrossWorkflowTracker(); t.addDependency('b', 'a'); t.markCompleted('a'); t.markCompleted('b')
    expect(t.getAffectedByChange('a')).toContain('b')
  })
})
