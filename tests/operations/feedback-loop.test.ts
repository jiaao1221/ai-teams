import { describe, it, expect } from 'vitest'
import { FeedbackLoopConnector } from '@/lib/operations/feedback-loop'

describe('FeedbackLoopConnector', () => {
  it('collects feedback', () => {
    const c = new FeedbackLoopConnector()
    c.addFeedback({ source: 'slo', type: 'slo_breach', data: { slo: 'latency' } })
    c.addFeedback({ source: 'incident', type: 'recurring_bug', data: { service: 'auth' } })
    expect(c.getAllFeedback()).toHaveLength(2)
  })
  it('generates discovery input', () => {
    const c = new FeedbackLoopConnector()
    c.addFeedback({ source: 'slo', type: 'slo_breach', data: { slo: 'latency' } })
    c.addFeedback({ source: 'user', type: 'feature_request', data: { description: 'Add dark mode' } })
    const input = c.generateDiscoveryInput()
    expect(input.issues).toHaveLength(1); expect(input.featureRequests).toHaveLength(1)
  })
  it('prioritizes by severity', () => {
    const c = new FeedbackLoopConnector()
    c.addFeedback({ source: 'inc', type: 'recurring_bug', data: { severity: 'low' } })
    c.addFeedback({ source: 'inc', type: 'recurring_bug', data: { severity: 'critical' } })
    const input = c.generateDiscoveryInput()
    expect(input.issues[0].data.severity).toBe('critical')
  })
  it('clears after generating', () => {
    const c = new FeedbackLoopConnector()
    c.addFeedback({ source: 'test', type: 'slo_breach', data: {} })
    c.generateDiscoveryInput()
    expect(c.getAllFeedback()).toHaveLength(0)
  })
})
