# V4 Operations & Continuous Loop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development

**Goal:** Add SRE capabilities, event-driven incident response, long-term memory, and the Operations→Discovery feedback loop.

**Tech Stack:** TypeScript, Vitest

**Spec:** Sections 6.2 Phase 9-10, Section 8 V4

---

## Task 1: Incident Response Pipeline

- Create: `src/lib/operations/incident-response.ts`
- Test: `tests/operations/incident-response.test.ts`

### Test:
```typescript
import { describe, it, expect } from 'vitest'
import { IncidentResponsePipeline } from '@/lib/operations/incident-response'

describe('IncidentResponsePipeline', () => {
  it('creates incident from alert', () => {
    const p = new IncidentResponsePipeline()
    const incident = p.createFromAlert({ alertId: 'a-1', service: 'user-service', severity: 'critical', message: 'Error rate > 5%' })
    expect(incident.id).toBeDefined()
    expect(incident.status).toBe('investigating')
    expect(incident.severity).toBe('critical')
  })

  it('tracks investigation steps', () => {
    const p = new IncidentResponsePipeline()
    const inc = p.createFromAlert({ alertId: 'a-1', service: 'svc', severity: 'high', message: 'Latency spike' })
    p.addStep(inc.id, 'analyze_logs', 'Found timeout in DB connection pool')
    p.addStep(inc.id, 'identify_root_cause', 'Connection pool exhausted due to leak in auth middleware')
    expect(p.getSteps(inc.id)).toHaveLength(2)
  })

  it('generates fix recommendation', () => {
    const p = new IncidentResponsePipeline()
    const inc = p.createFromAlert({ alertId: 'a-1', service: 'svc', severity: 'critical', message: 'OOM' })
    p.addStep(inc.id, 'root_cause', 'Memory leak in image processing')
    const rec = p.generateFixRecommendation(inc.id)
    expect(rec.shouldCreateWorkflow).toBe(true)
    expect(rec.description).toContain('image processing')
  })

  it('resolves incident', () => {
    const p = new IncidentResponsePipeline()
    const inc = p.createFromAlert({ alertId: 'a-1', service: 'svc', severity: 'low', message: 'Warning' })
    p.resolve(inc.id, 'Fixed by config change')
    expect(p.getIncident(inc.id)!.status).toBe('resolved')
  })
})
```

### Implementation:
```typescript
import { v4 as uuid } from 'uuid'

interface Alert { alertId: string; service: string; severity: 'critical' | 'high' | 'medium' | 'low'; message: string }
interface Step { action: string; finding: string; timestamp: string }
interface Incident { id: string; alert: Alert; status: 'investigating' | 'mitigating' | 'resolved'; severity: string; steps: Step[]; resolution?: string }
interface FixRecommendation { shouldCreateWorkflow: boolean; description: string }

export class IncidentResponsePipeline {
  private incidents = new Map<string, Incident>()

  createFromAlert(alert: Alert): Incident {
    const inc: Incident = { id: uuid(), alert, status: 'investigating', severity: alert.severity, steps: [] }
    this.incidents.set(inc.id, inc); return inc
  }

  addStep(id: string, action: string, finding: string): void {
    const inc = this.incidents.get(id)
    if (inc) inc.steps.push({ action, finding, timestamp: new Date().toISOString() })
  }

  getSteps(id: string): Step[] { return this.incidents.get(id)?.steps || [] }
  getIncident(id: string) { return this.incidents.get(id) }

  generateFixRecommendation(id: string): FixRecommendation {
    const inc = this.incidents.get(id)
    if (!inc) return { shouldCreateWorkflow: false, description: '' }
    const lastStep = inc.steps[inc.steps.length - 1]
    const isCritical = inc.severity === 'critical' || inc.severity === 'high'
    return { shouldCreateWorkflow: isCritical, description: `Fix for ${inc.alert.service}: ${lastStep?.finding || inc.alert.message}` }
  }

  resolve(id: string, resolution: string): void {
    const inc = this.incidents.get(id)
    if (inc) { inc.status = 'resolved'; inc.resolution = resolution }
  }
}
```

Commit: `feat(ops): add IncidentResponsePipeline for alert-driven investigation and fix recommendations`

---

## Task 2: SLO Monitor

- Create: `src/lib/operations/slo-monitor.ts`
- Test: `tests/operations/slo-monitor.test.ts`

### Test:
```typescript
import { describe, it, expect } from 'vitest'
import { SLOMonitor } from '@/lib/operations/slo-monitor'

describe('SLOMonitor', () => {
  it('defines SLO target', () => {
    const m = new SLOMonitor()
    m.defineSLO('api-latency', { target: 99.9, metric: 'p99_latency_ms', threshold: 200, window: '30d' })
    expect(m.getSLO('api-latency')).toBeDefined()
  })

  it('records measurements and calculates compliance', () => {
    const m = new SLOMonitor()
    m.defineSLO('availability', { target: 99.5, metric: 'uptime_percent', threshold: 100, window: '30d' })
    m.recordMeasurement('availability', 100)
    m.recordMeasurement('availability', 100)
    m.recordMeasurement('availability', 0)
    expect(m.getCompliance('availability')).toBeCloseTo(66.67, 0)
  })

  it('calculates error budget', () => {
    const m = new SLOMonitor()
    m.defineSLO('latency', { target: 99.0, metric: 'p99', threshold: 200, window: '30d' })
    for (let i = 0; i < 100; i++) m.recordMeasurement('latency', i < 98 ? 100 : 300)
    const budget = m.getErrorBudget('latency')
    expect(budget.remaining).toBeCloseTo(0, 0)
  })

  it('flags SLO breach', () => {
    const m = new SLOMonitor()
    m.defineSLO('uptime', { target: 99.9, metric: 'uptime', threshold: 100, window: '7d' })
    for (let i = 0; i < 10; i++) m.recordMeasurement('uptime', i < 5 ? 100 : 0)
    expect(m.isBreached('uptime')).toBe(true)
  })
})
```

### Implementation:
```typescript
interface SLODefinition { target: number; metric: string; threshold: number; window: string }

export class SLOMonitor {
  private slos = new Map<string, SLODefinition>()
  private measurements = new Map<string, number[]>()

  defineSLO(name: string, def: SLODefinition): void { this.slos.set(name, def); this.measurements.set(name, []) }
  getSLO(name: string) { return this.slos.get(name) }

  recordMeasurement(name: string, value: number): void {
    const list = this.measurements.get(name) || []; list.push(value); this.measurements.set(name, list)
  }

  getCompliance(name: string): number {
    const slo = this.slos.get(name); const ms = this.measurements.get(name)
    if (!slo || !ms || ms.length === 0) return 100
    const good = ms.filter(v => v <= slo.threshold).length
    return (good / ms.length) * 100
  }

  getErrorBudget(name: string): { total: number; used: number; remaining: number } {
    const slo = this.slos.get(name)
    if (!slo) return { total: 0, used: 0, remaining: 0 }
    const total = 100 - slo.target
    const compliance = this.getCompliance(name)
    const used = Math.max(0, 100 - compliance)
    return { total, used, remaining: Math.max(0, total - used) }
  }

  isBreached(name: string): boolean {
    const slo = this.slos.get(name)
    if (!slo) return false
    return this.getCompliance(name) < slo.target
  }
}
```

Commit: `feat(ops): add SLOMonitor for SLO tracking, compliance calculation, and error budget`

---

## Task 3: Feedback Loop Connector

- Create: `src/lib/operations/feedback-loop.ts`
- Test: `tests/operations/feedback-loop.test.ts`

### Test:
```typescript
import { describe, it, expect } from 'vitest'
import { FeedbackLoopConnector } from '@/lib/operations/feedback-loop'

describe('FeedbackLoopConnector', () => {
  it('collects operational feedback', () => {
    const c = new FeedbackLoopConnector()
    c.addFeedback({ source: 'slo_monitor', type: 'slo_breach', data: { slo: 'latency', compliance: 98.5 } })
    c.addFeedback({ source: 'incident', type: 'recurring_bug', data: { service: 'auth', count: 3 } })
    expect(c.getAllFeedback()).toHaveLength(2)
  })

  it('generates discovery input from feedback', () => {
    const c = new FeedbackLoopConnector()
    c.addFeedback({ source: 'slo_monitor', type: 'slo_breach', data: { slo: 'latency', compliance: 95 } })
    c.addFeedback({ source: 'user_report', type: 'feature_request', data: { description: 'Add dark mode' } })
    const input = c.generateDiscoveryInput()
    expect(input.issues).toHaveLength(1)
    expect(input.featureRequests).toHaveLength(1)
  })

  it('prioritizes by severity', () => {
    const c = new FeedbackLoopConnector()
    c.addFeedback({ source: 'incident', type: 'recurring_bug', data: { severity: 'low' } })
    c.addFeedback({ source: 'incident', type: 'recurring_bug', data: { severity: 'critical' } })
    const input = c.generateDiscoveryInput()
    expect(input.issues[0].data.severity).toBe('critical')
  })

  it('clears feedback after generating input', () => {
    const c = new FeedbackLoopConnector()
    c.addFeedback({ source: 'test', type: 'slo_breach', data: {} })
    c.generateDiscoveryInput()
    expect(c.getAllFeedback()).toHaveLength(0)
  })
})
```

### Implementation:
```typescript
interface Feedback { source: string; type: 'slo_breach' | 'recurring_bug' | 'feature_request' | 'performance_degradation'; data: Record<string, any> }
interface DiscoveryInput { issues: Feedback[]; featureRequests: Feedback[] }

const SEVERITY_ORDER: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 }

export class FeedbackLoopConnector {
  private feedback: Feedback[] = []

  addFeedback(fb: Feedback): void { this.feedback.push(fb) }
  getAllFeedback(): Feedback[] { return [...this.feedback] }

  generateDiscoveryInput(): DiscoveryInput {
    const issues = this.feedback.filter(f => f.type !== 'feature_request')
      .sort((a, b) => (SEVERITY_ORDER[a.data.severity] ?? 99) - (SEVERITY_ORDER[b.data.severity] ?? 99))
    const featureRequests = this.feedback.filter(f => f.type === 'feature_request')
    this.feedback = []
    return { issues, featureRequests }
  }
}
```

Commit: `feat(ops): add FeedbackLoopConnector for Operations→Discovery continuous iteration`
