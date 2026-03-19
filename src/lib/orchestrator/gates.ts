import type { GateConditionType, GateTemplate } from './types'
import { GATE_TEMPLATES } from './types'

export type GateStatus = 'pending' | 'passed' | 'failed' | 'waiting_human'

export interface GateCondition {
  type: GateConditionType
  target: string
  met: boolean
  metadata?: Record<string, unknown>
}

export class GateChecker {
  static evaluate(conditions: GateCondition[]): GateStatus {
    if (conditions.length === 0) return 'pending'
    const unmet = conditions.filter(c => !c.met)
    if (unmet.length === 0) return 'passed'
    if (unmet.some(c => c.type === 'human_approved')) return 'waiting_human'
    return 'failed'
  }

  static getUnmetConditions(conditions: GateCondition[]): GateCondition[] {
    return conditions.filter(c => !c.met)
  }

  static markConditionMet(conditions: GateCondition[], type: GateConditionType): GateCondition[] {
    return conditions.map(c => c.type === type ? { ...c, met: true } : c)
  }

  static fromTemplate(templateName: string): GateCondition[] {
    const template = GATE_TEMPLATES[templateName]
    if (!template) throw new Error(`Unknown gate template: ${templateName}`)
    return template.conditions.map(type => ({ type, target: templateName, met: false }))
  }
}
