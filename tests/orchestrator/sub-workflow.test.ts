import { describe, it, expect } from 'vitest'
import { SubWorkflowManager } from '@/lib/orchestrator/sub-workflow'
import type { SubWorkflowStatus } from '@/lib/orchestrator/types'

describe('SubWorkflowManager', () => {
  it('creates child workflows from parent', () => {
    const manager = new SubWorkflowManager('parent-run-1')
    const child = manager.createChild('service-a')
    expect(child.id).toBeDefined()
    expect(child.parentRunId).toBe('parent-run-1')
    expect(child.label).toBe('service-a')
    expect(child.status).toBe('pending')
  })

  it('tracks multiple children', () => {
    const manager = new SubWorkflowManager('parent-run-1')
    manager.createChild('service-a')
    manager.createChild('service-b')
    manager.createChild('service-c')
    expect(manager.getChildren()).toHaveLength(3)
  })

  it('reports convergence when all children complete', () => {
    const manager = new SubWorkflowManager('parent-run-1')
    const a = manager.createChild('service-a')
    const b = manager.createChild('service-b')
    expect(manager.isConverged()).toBe(false)
    manager.updateStatus(a.id, 'completed')
    expect(manager.isConverged()).toBe(false)
    manager.updateStatus(b.id, 'completed')
    expect(manager.isConverged()).toBe(true)
  })

  it('reports failure if any child fails', () => {
    const manager = new SubWorkflowManager('parent-run-1')
    const a = manager.createChild('service-a')
    manager.createChild('service-b')
    manager.updateStatus(a.id, 'failed')
    expect(manager.hasFailed()).toBe(true)
    expect(manager.isConverged()).toBe(false)
  })

  it('returns pending children', () => {
    const manager = new SubWorkflowManager('parent-run-1')
    const a = manager.createChild('service-a')
    const b = manager.createChild('service-b')
    manager.updateStatus(a.id, 'running')
    expect(manager.getPending().map(c => c.id)).toEqual([b.id])
  })
})
