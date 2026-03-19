import { describe, it, expect } from 'vitest'
import { GateChecker } from '@/lib/orchestrator/gates'
import { GATE_TEMPLATES } from '@/lib/orchestrator/types'

describe('GateChecker', () => {
  it('evaluates basic conditions (V1 compat)', () => {
    const result = GateChecker.evaluate([
      { type: 'artifact_exists', target: 'spec', met: true },
      { type: 'review_passed', target: 'design', met: true },
    ])
    expect(result).toBe('passed')
  })

  it('returns waiting_human when human_approved is unmet', () => {
    const result = GateChecker.evaluate([
      { type: 'artifact_exists', target: 'spec', met: true },
      { type: 'human_approved', target: 'gate:plan', met: false },
    ])
    expect(result).toBe('waiting_human')
  })

  it('returns failed when non-human condition is unmet', () => {
    const result = GateChecker.evaluate([
      { type: 'tests_passed', target: 'unit', met: false },
    ])
    expect(result).toBe('failed')
  })

  it('creates conditions from gate template', () => {
    const conditions = GateChecker.fromTemplate('merge_gate')
    expect(conditions).toHaveLength(4)
    expect(conditions.map(c => c.type)).toEqual(
      GATE_TEMPLATES.merge_gate.conditions
    )
    expect(conditions.every(c => c.target === 'merge_gate')).toBe(true)
    expect(conditions.every(c => !c.met)).toBe(true)
  })

  it('marks condition met immutably', () => {
    const conditions = GateChecker.fromTemplate('security_gate')
    expect(GateChecker.evaluate(conditions)).toBe('failed')
    const updated = GateChecker.markConditionMet(conditions, 'sast_passed')
    const updated2 = GateChecker.markConditionMet(updated, 'sca_passed')
    const updated3 = GateChecker.markConditionMet(updated2, 'secret_scan_passed')
    expect(GateChecker.evaluate(updated3)).toBe('passed')
  })

  it('evaluates dependency_completed condition', () => {
    const conditions = [
      { type: 'dependency_completed' as const, target: 'child-run-1', met: false },
    ]
    expect(GateChecker.evaluate(conditions)).toBe('failed')
    const updated = GateChecker.markConditionMet(conditions, 'dependency_completed')
    expect(GateChecker.evaluate(updated)).toBe('passed')
  })
})
