import { describe, it, expect } from 'vitest'
import { SLOMonitor } from '@/lib/operations/slo-monitor'

describe('SLOMonitor', () => {
  it('defines SLO target', () => {
    const m = new SLOMonitor(); m.defineSLO('api-latency', { target: 99.9, metric: 'p99_latency_ms', threshold: 200, window: '30d' })
    expect(m.getSLO('api-latency')).toBeDefined()
  })
  it('calculates compliance', () => {
    const m = new SLOMonitor(); m.defineSLO('avail', { target: 99.5, metric: 'uptime', threshold: 100, window: '30d' })
    m.recordMeasurement('avail', 100); m.recordMeasurement('avail', 100); m.recordMeasurement('avail', 0)
    expect(m.getCompliance('avail')).toBeCloseTo(66.67, 0)
  })
  it('calculates error budget', () => {
    const m = new SLOMonitor(); m.defineSLO('lat', { target: 99.0, metric: 'p99', threshold: 200, window: '30d' })
    for (let i = 0; i < 100; i++) m.recordMeasurement('lat', i < 98 ? 100 : 300)
    expect(m.getErrorBudget('lat').remaining).toBeCloseTo(0, 0)
  })
  it('flags SLO breach', () => {
    const m = new SLOMonitor(); m.defineSLO('up', { target: 99.9, metric: 'uptime', threshold: 100, window: '7d' })
    for (let i = 0; i < 10; i++) m.recordMeasurement('up', i < 5 ? 100 : 0)
    expect(m.isBreached('up')).toBe(true)
  })
})
