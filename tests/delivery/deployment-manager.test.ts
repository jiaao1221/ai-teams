import { describe, it, expect } from 'vitest'
import { DeploymentManager } from '@/lib/delivery/deployment-manager'

describe('DeploymentManager', () => {
  it('creates blue-green deployment plan', () => {
    const plan = new DeploymentManager().createPlan({ strategy: 'blue-green', service: 'user-service', image: 'user:v2', environment: 'production' })
    expect(plan.steps).toContain('deploy-green'); expect(plan.steps).toContain('switch-traffic'); expect(plan.rollbackStep).toBe('switch-back-blue')
  })
  it('creates canary deployment plan', () => {
    const plan = new DeploymentManager().createPlan({ strategy: 'canary', service: 'api-gw', image: 'gw:v3', environment: 'production', canaryPercent: 10 })
    expect(plan.steps).toContain('deploy-canary'); expect(plan.steps).toContain('promote-full')
  })
  it('creates rolling deployment plan', () => {
    const plan = new DeploymentManager().createPlan({ strategy: 'rolling', service: 'chat', image: 'chat:v1', environment: 'staging' })
    expect(plan.steps).toContain('rolling-update')
  })
  it('tracks deployment status', () => {
    const mgr = new DeploymentManager()
    const plan = mgr.createPlan({ strategy: 'blue-green', service: 'svc', image: 'img:v1', environment: 'prod' })
    expect(plan.status).toBe('pending'); mgr.updateStatus(plan.id, 'deploying'); expect(mgr.getPlan(plan.id)!.status).toBe('deploying')
  })
  it('triggers rollback on failure', () => {
    const mgr = new DeploymentManager()
    const plan = mgr.createPlan({ strategy: 'blue-green', service: 'svc', image: 'img:v1', environment: 'prod' })
    mgr.updateStatus(plan.id, 'failed'); expect(mgr.shouldRollback(plan.id)).toBe(true)
  })
})
