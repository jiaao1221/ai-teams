import { describe, it, expect } from 'vitest'
import { IncidentResponsePipeline } from '@/lib/operations/incident-response'

describe('IncidentResponsePipeline', () => {
  it('creates incident from alert', () => {
    const p = new IncidentResponsePipeline()
    const inc = p.createFromAlert({ alertId: 'a-1', service: 'user-service', severity: 'critical', message: 'Error rate > 5%' })
    expect(inc.id).toBeDefined(); expect(inc.status).toBe('investigating'); expect(inc.severity).toBe('critical')
  })
  it('tracks investigation steps', () => {
    const p = new IncidentResponsePipeline()
    const inc = p.createFromAlert({ alertId: 'a-1', service: 'svc', severity: 'high', message: 'Latency spike' })
    p.addStep(inc.id, 'analyze_logs', 'Found timeout in DB connection pool')
    p.addStep(inc.id, 'identify_root_cause', 'Connection pool exhausted')
    expect(p.getSteps(inc.id)).toHaveLength(2)
  })
  it('generates fix recommendation', () => {
    const p = new IncidentResponsePipeline()
    const inc = p.createFromAlert({ alertId: 'a-1', service: 'svc', severity: 'critical', message: 'OOM' })
    p.addStep(inc.id, 'root_cause', 'Memory leak in image processing')
    const rec = p.generateFixRecommendation(inc.id)
    expect(rec.shouldCreateWorkflow).toBe(true); expect(rec.description).toContain('image processing')
  })
  it('resolves incident', () => {
    const p = new IncidentResponsePipeline()
    const inc = p.createFromAlert({ alertId: 'a-1', service: 'svc', severity: 'low', message: 'Warning' })
    p.resolve(inc.id, 'Fixed by config change')
    expect(p.getIncident(inc.id)!.status).toBe('resolved')
  })
})
