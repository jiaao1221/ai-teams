import { describe, it, expect } from 'vitest'
import { MetricsCollector } from '@/lib/orchestrator/metrics'

describe('MetricsCollector', () => {
  it('tracks LLM token usage per agent', () => {
    const m = new MetricsCollector()
    m.recordTokenUsage('agent-a', 'anthropic', 1500, 500)
    m.recordTokenUsage('agent-a', 'anthropic', 1000, 300)
    const u = m.getTokenUsage('agent-a')
    expect(u.inputTokens).toBe(2500); expect(u.outputTokens).toBe(800)
  })
  it('tracks phase duration', () => {
    const m = new MetricsCollector()
    m.startPhase('discovery'); m.endPhase('discovery')
    expect(m.getPhaseDuration('discovery')).toBeGreaterThanOrEqual(0)
  })
  it('tracks gate pass/fail counts', () => {
    const m = new MetricsCollector()
    m.recordGateResult('gate:sec', true); m.recordGateResult('gate:sec', false); m.recordGateResult('gate:sec', true)
    const s = m.getGateStats('gate:sec')
    expect(s.passes).toBe(2); expect(s.failures).toBe(1)
  })
  it('calculates rework ratio', () => {
    const m = new MetricsCollector()
    m.recordGateResult('g', true); m.recordGateResult('g', true); m.recordGateResult('g', false)
    expect(m.getReworkRatio()).toBeCloseTo(1/3, 1)
  })
  it('generates summary', () => {
    const m = new MetricsCollector()
    m.recordTokenUsage('a', 'anthropic', 1000, 500); m.recordGateResult('g', true)
    const r = m.getSummary()
    expect(r.totalTokens).toBe(1500); expect(r.totalGateChecks).toBe(1)
  })
})
