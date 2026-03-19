import { v4 as uuid } from 'uuid'

interface Alert { alertId: string; service: string; severity: 'critical' | 'high' | 'medium' | 'low'; message: string }
interface Step { action: string; finding: string; timestamp: string }
interface Incident { id: string; alert: Alert; status: 'investigating' | 'mitigating' | 'resolved'; severity: string; steps: Step[]; resolution?: string }
interface FixRecommendation { shouldCreateWorkflow: boolean; description: string }

export class IncidentResponsePipeline {
  private incidents = new Map<string, Incident>()

  createFromAlert(alert: Alert): Incident {
    const inc: Incident = { id: uuid(), alert, status: 'investigating', severity: alert.severity, steps: [] }
    this.incidents.set(inc.id, inc)
    return inc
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
    return {
      shouldCreateWorkflow: inc.severity === 'critical' || inc.severity === 'high',
      description: `Fix for ${inc.alert.service}: ${lastStep?.finding || inc.alert.message}`
    }
  }

  resolve(id: string, resolution: string): void {
    const inc = this.incidents.get(id)
    if (inc) { inc.status = 'resolved'; inc.resolution = resolution }
  }
}
