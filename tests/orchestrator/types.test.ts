import { describe, it, expect } from 'vitest'
import {
  PHASE_ORDER,
  WorkflowPhase,
  GateConditionType,
  GateTemplate,
  GATE_TEMPLATES,
  SubWorkflowStatus,
} from '@/lib/orchestrator/types'

describe('WorkflowPhase', () => {
  it('includes all V2 phases in correct order', () => {
    expect(PHASE_ORDER).toEqual([
      'brainstorming',
      'ui_design',
      'planning',
      'detailed_design',
      'implementing',
      'security_audit',
      'finishing',
      'delivery',
      'operations',
      'iteration',
    ])
  })
})

describe('GateConditionType', () => {
  it('includes new condition types', () => {
    const types: GateConditionType[] = [
      'artifact_exists',
      'review_passed',
      'tests_passed',
      'human_approved',
      'sast_passed',
      'sca_passed',
      'secret_scan_passed',
      'coverage_met',
      'lint_passed',
      'build_passed',
      'dependency_completed',
    ]
    expect(types).toHaveLength(11)
  })
})

describe('GATE_TEMPLATES', () => {
  it('defines merge_gate template', () => {
    expect(GATE_TEMPLATES.merge_gate).toEqual({
      baseType: 'auto',
      conditions: ['lint_passed', 'tests_passed', 'coverage_met', 'review_passed'],
    })
  })

  it('defines security_gate template with 3 conditions', () => {
    expect(GATE_TEMPLATES.security_gate).toEqual({
      baseType: 'auto',
      conditions: ['sast_passed', 'sca_passed', 'secret_scan_passed'],
    })
  })
})

describe('SubWorkflowStatus', () => {
  it('has valid statuses', () => {
    const statuses: SubWorkflowStatus[] = ['pending', 'running', 'completed', 'failed']
    expect(statuses).toHaveLength(4)
  })
})
