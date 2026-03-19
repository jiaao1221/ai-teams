import { describe, it, expect } from 'vitest'
import { MergeGateEvaluator } from '@/lib/orchestrator/merge-gate'

describe('MergeGateEvaluator', () => {
  it('passes when all checks succeed', () => {
    const r = new MergeGateEvaluator().evaluate({ lintPassed: true, typeCheckPassed: true, testsPassed: true, coverageMet: true, coveragePercent: 85, securityPassed: true, buildPassed: true, reviewApproved: true })
    expect(r.passed).toBe(true); expect(r.failures).toHaveLength(0)
  })
  it('fails when lint fails', () => {
    const r = new MergeGateEvaluator().evaluate({ lintPassed: false, typeCheckPassed: true, testsPassed: true, coverageMet: true, coveragePercent: 85, securityPassed: true, buildPassed: true, reviewApproved: true })
    expect(r.passed).toBe(false); expect(r.failures).toContain('lint')
  })
  it('fails when coverage below threshold', () => {
    const r = new MergeGateEvaluator(90).evaluate({ lintPassed: true, typeCheckPassed: true, testsPassed: true, coverageMet: false, coveragePercent: 75, securityPassed: true, buildPassed: true, reviewApproved: true })
    expect(r.passed).toBe(false); expect(r.failures).toContain('coverage')
  })
  it('fails when review not approved', () => {
    const r = new MergeGateEvaluator().evaluate({ lintPassed: true, typeCheckPassed: true, testsPassed: true, coverageMet: true, coveragePercent: 85, securityPassed: true, buildPassed: true, reviewApproved: false })
    expect(r.passed).toBe(false); expect(r.failures).toContain('review')
  })
  it('reports multiple failures', () => {
    const r = new MergeGateEvaluator().evaluate({ lintPassed: false, typeCheckPassed: false, testsPassed: false, coverageMet: false, coveragePercent: 30, securityPassed: false, buildPassed: false, reviewApproved: false })
    expect(r.passed).toBe(false); expect(r.failures.length).toBeGreaterThanOrEqual(6)
  })
})
