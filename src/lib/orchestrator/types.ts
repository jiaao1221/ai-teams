export type WorkflowPhase =
  | 'brainstorming'
  | 'ui_design'
  | 'planning'
  | 'detailed_design'
  | 'implementing'
  | 'security_audit'
  | 'finishing'
  | 'delivery'
  | 'operations'
  | 'iteration'

export type WorkflowStatus = 'idle' | 'running' | 'paused' | 'completed' | 'failed'

export type TaskStatus = 'pending' | 'running' | 'reviewing' | 'completed' | 'failed'

export type SubWorkflowStatus = 'pending' | 'running' | 'completed' | 'failed'

export type GateBaseType = 'auto' | 'human' | 'hybrid'

export type GateConditionType =
  | 'artifact_exists'
  | 'review_passed'
  | 'tests_passed'
  | 'human_approved'
  | 'sast_passed'
  | 'sca_passed'
  | 'secret_scan_passed'
  | 'coverage_met'
  | 'lint_passed'
  | 'build_passed'
  | 'dependency_completed'

export interface GateTemplate {
  baseType: GateBaseType
  conditions: GateConditionType[]
}

export const GATE_TEMPLATES: Record<string, GateTemplate> = {
  merge_gate: {
    baseType: 'auto',
    conditions: ['lint_passed', 'tests_passed', 'coverage_met', 'review_passed'],
  },
  security_gate: {
    baseType: 'auto',
    conditions: ['sast_passed', 'sca_passed', 'secret_scan_passed'],
  },
}

export interface PhaseTransition {
  from: WorkflowPhase
  to: WorkflowPhase
  gateId: string
}

export const PHASE_ORDER: WorkflowPhase[] = [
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
]

export const PHASE_TRANSITIONS: PhaseTransition[] = PHASE_ORDER.slice(0, -1).map((phase, i) => ({
  from: phase,
  to: PHASE_ORDER[i + 1],
  gateId: `gate:${phase}-to-${PHASE_ORDER[i + 1]}`,
}))
