import { describe, it, expect } from 'vitest'
import { ReleasePlanner } from '@/lib/orchestrator/release-planner'

describe('ReleasePlanner', () => {
  it('creates a release with stories', () => {
    const p = new ReleasePlanner()
    p.createRelease('v1.0', [{ id: 'S-001', title: 'User registration', priority: 8 }, { id: 'S-002', title: 'Login flow', priority: 9 }])
    expect(p.getRelease('v1.0')!.stories).toHaveLength(2)
  })
  it('sorts stories by priority', () => {
    const p = new ReleasePlanner()
    p.createRelease('v1.0', [{ id: 'S-001', title: 'Low', priority: 3 }, { id: 'S-002', title: 'High', priority: 9 }, { id: 'S-003', title: 'Med', priority: 6 }])
    const sorted = p.getPrioritizedStories('v1.0')
    expect(sorted[0].id).toBe('S-002'); expect(sorted[2].id).toBe('S-001')
  })
  it('tracks release status', () => {
    const p = new ReleasePlanner()
    p.createRelease('v1.0', [{ id: 'S-001', title: 'F', priority: 5 }])
    expect(p.getRelease('v1.0')!.status).toBe('planning')
    p.updateStatus('v1.0', 'in_progress')
    expect(p.getRelease('v1.0')!.status).toBe('in_progress')
  })
  it('lists all releases', () => {
    const p = new ReleasePlanner()
    p.createRelease('v1.0', []); p.createRelease('v1.1', [])
    expect(p.getAllReleases()).toHaveLength(2)
  })
})
