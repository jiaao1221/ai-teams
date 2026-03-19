import { describe, it, expect } from 'vitest'
import { CIPipelineGenerator } from '@/lib/delivery/ci-generator'
import { DeploymentManager } from '@/lib/delivery/deployment-manager'
import { IncidentResponsePipeline } from '@/lib/operations/incident-response'
import { SLOMonitor } from '@/lib/operations/slo-monitor'
import { FeedbackLoopConnector } from '@/lib/operations/feedback-loop'

describe('Delivery + Operations Integration', () => {
  it('full delivery pipeline: CI → deploy → health check', () => {
    // generate CI config
    const ci = new CIPipelineGenerator()
    const yaml = ci.generate({
      platform: 'github-actions', runtime: 'node',
      testCommand: 'npm test', buildCommand: 'npm run build',
      dockerImage: 'ai-teams:v2.0', includeSecurityScan: true,
    })
    expect(yaml).toContain('npm test')
    expect(yaml).toContain('security')

    // create deployment plan
    const deployer = new DeploymentManager()
    const plan = deployer.createPlan({
      strategy: 'blue-green', service: 'ai-teams',
      image: 'ai-teams:v2.0', environment: 'production',
    })
    expect(plan.status).toBe('pending')
    expect(plan.steps).toContain('deploy-green')

    // simulate deployment
    deployer.updateStatus(plan.id, 'deploying')
    deployer.updateStatus(plan.id, 'healthy')
    expect(deployer.getPlan(plan.id)!.status).toBe('healthy')
    expect(deployer.shouldRollback(plan.id)).toBe(false)
  })

  it('deployment failure triggers rollback', () => {
    const deployer = new DeploymentManager()
    const plan = deployer.createPlan({
      strategy: 'canary', service: 'user-service',
      image: 'user:v3', environment: 'production', canaryPercent: 10,
    })
    deployer.updateStatus(plan.id, 'deploying')
    deployer.updateStatus(plan.id, 'failed')
    expect(deployer.shouldRollback(plan.id)).toBe(true)
    expect(plan.rollbackStep).toBe('remove-canary')
  })

  it('incident response → fix recommendation → feedback loop', () => {
    const incident = new IncidentResponsePipeline()
    const feedback = new FeedbackLoopConnector()

    // alert triggers incident
    const inc = incident.createFromAlert({
      alertId: 'alert-42', service: 'auth-service',
      severity: 'critical', message: 'Error rate > 10%',
    })
    incident.addStep(inc.id, 'analyze_logs', 'Auth token validation failing for expired certs')
    incident.addStep(inc.id, 'root_cause', 'TLS certificate expired on auth-service')

    // generate fix recommendation
    const rec = incident.generateFixRecommendation(inc.id)
    expect(rec.shouldCreateWorkflow).toBe(true)
    expect(rec.description).toContain('TLS certificate')

    // resolve and feed back
    incident.resolve(inc.id, 'Renewed TLS cert, deployed hotfix')
    feedback.addFeedback({
      source: 'incident', type: 'recurring_bug',
      data: { severity: 'critical', service: 'auth-service', description: 'TLS cert expiry' },
    })

    const input = feedback.generateDiscoveryInput()
    expect(input.issues).toHaveLength(1)
    expect(input.issues[0].data.severity).toBe('critical')
  })

  it('SLO monitoring → breach → feedback loop', () => {
    const slo = new SLOMonitor()
    const feedback = new FeedbackLoopConnector()

    slo.defineSLO('api-latency', { target: 99.0, metric: 'p99_latency_ms', threshold: 200, window: '30d' })

    // simulate measurements (95% good)
    for (let i = 0; i < 100; i++) {
      slo.recordMeasurement('api-latency', i < 95 ? 150 : 500)
    }

    const compliance = slo.getCompliance('api-latency')
    expect(compliance).toBe(95)

    if (slo.isBreached('api-latency')) {
      feedback.addFeedback({
        source: 'slo_monitor', type: 'slo_breach',
        data: { slo: 'api-latency', compliance, target: 99.0 },
      })
    }

    const budget = slo.getErrorBudget('api-latency')
    expect(budget.total).toBe(1) // 100 - 99 = 1%
    expect(budget.used).toBe(5) // 100 - 95 = 5%

    const input = feedback.generateDiscoveryInput()
    expect(input.issues).toHaveLength(1)
  })

  it('multi-service deployment coordination', () => {
    const deployer = new DeploymentManager()

    const plans = [
      deployer.createPlan({ strategy: 'rolling', service: 'user-service', image: 'user:v2', environment: 'staging' }),
      deployer.createPlan({ strategy: 'rolling', service: 'chat-service', image: 'chat:v2', environment: 'staging' }),
      deployer.createPlan({ strategy: 'blue-green', service: 'api-gateway', image: 'gw:v2', environment: 'staging' }),
    ]

    // deploy all
    for (const p of plans) {
      deployer.updateStatus(p.id, 'deploying')
      deployer.updateStatus(p.id, 'healthy')
    }

    expect(plans.every(p => deployer.getPlan(p.id)!.status === 'healthy')).toBe(true)
  })
})
