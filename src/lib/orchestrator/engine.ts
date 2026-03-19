import { EventEmitter } from 'events'
import type { WorkflowPhase, WorkflowStatus } from './types'
import { PHASE_ORDER } from './types'
import { PhaseGraph } from './phase-graph'

export class WorkflowEngine extends EventEmitter {
  private workflowId: string
  private graph: PhaseGraph
  private phase: WorkflowPhase | null = null
  private status: WorkflowStatus = 'idle'

  constructor(workflowId: string, graph?: PhaseGraph) {
    super()
    this.workflowId = workflowId
    if (graph) {
      this.graph = graph
    } else {
      this.graph = new PhaseGraph()
      this.graph.addSequence(PHASE_ORDER)
    }
  }

  getWorkflowId(): string { return this.workflowId }
  getCurrentPhase(): WorkflowPhase | null { return this.phase }
  getStatus(): WorkflowStatus { return this.status }

  start(): void {
    this.status = 'running'
    this.phase = this.graph.getStartPhase()
    this.emit('status_changed', this.status)
    this.emit('phase_changed', this.phase)
  }

  passGate(fromPhase?: WorkflowPhase): void {
    if (!this.phase) return
    if (fromPhase && this.phase !== fromPhase) return
    const next = this.graph.getNext(this.phase)
    if (next.length > 0) {
      const prev = this.phase
      this.phase = next[0]
      this.emit('gate_passed', prev, this.phase)
      this.emit('phase_changed', this.phase)
    }
  }

  passGateWithCondition(condition: string): void {
    if (!this.phase) return
    const target = this.graph.getConditionalNext(this.phase, condition)
    if (target) {
      const prev = this.phase
      this.phase = target
      this.emit('gate_passed', prev, this.phase)
      this.emit('phase_changed', this.phase)
    }
  }

  pause(): void {
    if (this.status === 'running') {
      this.status = 'paused'
      this.emit('status_changed', this.status)
    }
  }

  resume(): void {
    if (this.status === 'paused') {
      this.status = 'running'
      this.emit('status_changed', this.status)
    }
  }

  complete(): void {
    this.status = 'completed'
    this.emit('status_changed', this.status)
    this.emit('completed', this.workflowId)
  }

  fail(reason?: string): void {
    this.status = 'failed'
    this.emit('status_changed', this.status)
    this.emit('failed', { workflowId: this.workflowId, reason })
  }
}
