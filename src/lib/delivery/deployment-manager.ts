import { v4 as uuid } from 'uuid'

export interface DeployConfig {
  strategy: 'blue-green' | 'canary' | 'rolling'
  service: string
  image: string
  environment: string
  canaryPercent?: number
}

export interface DeployPlan {
  id: string
  config: DeployConfig
  steps: string[]
  rollbackStep: string
  status: 'pending' | 'deploying' | 'healthy' | 'failed' | 'rolled-back'
}

export class DeploymentManager {
  private plans = new Map<string, DeployPlan>()

  createPlan(config: DeployConfig): DeployPlan {
    const id = uuid()
    let steps: string[], rollbackStep: string

    switch (config.strategy) {
      case 'blue-green':
        steps = ['deploy-green', 'health-check', 'switch-traffic', 'health-check']
        rollbackStep = 'switch-back-blue'
        break
      case 'canary':
        steps = ['deploy-canary', 'monitor-canary', 'promote-full', 'health-check']
        rollbackStep = 'remove-canary'
        break
      case 'rolling':
        steps = ['rolling-update', 'health-check']
        rollbackStep = 'rollback-previous'
        break
    }

    const plan: DeployPlan = { id, config, steps, rollbackStep, status: 'pending' }
    this.plans.set(id, plan)
    return plan
  }

  getPlan(id: string) { return this.plans.get(id) }

  updateStatus(id: string, status: DeployPlan['status']) {
    const p = this.plans.get(id)
    if (p) p.status = status
  }

  shouldRollback(id: string) { return this.plans.get(id)?.status === 'failed' }
}
