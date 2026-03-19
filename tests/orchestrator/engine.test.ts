import { describe, it, expect } from 'vitest'
import { WorkflowEngine } from '@/lib/orchestrator/engine'
import { PhaseGraph } from '@/lib/orchestrator/phase-graph'

describe('WorkflowEngine (graph-based)', () => {
  function createDefaultGraph(): PhaseGraph {
    const graph = new PhaseGraph()
    graph.addSequence(['brainstorming', 'planning', 'implementing', 'finishing'])
    return graph
  }

  it('starts at first phase', () => {
    const engine = new WorkflowEngine('wf-1', createDefaultGraph())
    engine.start()
    expect(engine.getCurrentPhase()).toBe('brainstorming')
    expect(engine.getStatus()).toBe('running')
  })

  it('advances through phases via passGate', () => {
    const engine = new WorkflowEngine('wf-1', createDefaultGraph())
    engine.start()
    engine.passGate()
    expect(engine.getCurrentPhase()).toBe('planning')
  })

  it('emits phase_changed event', () => {
    const engine = new WorkflowEngine('wf-1', createDefaultGraph())
    const phases: string[] = []
    engine.on('phase_changed', (p: string) => phases.push(p))
    engine.start()
    engine.passGate()
    expect(phases).toContain('planning')
  })

  it('completes after last phase', () => {
    const engine = new WorkflowEngine('wf-1', createDefaultGraph())
    engine.start()
    engine.passGate()
    engine.passGate()
    engine.passGate()
    engine.complete()
    expect(engine.getStatus()).toBe('completed')
  })

  it('supports conditional branching', () => {
    const graph = new PhaseGraph()
    graph.addSequence(['implementing', 'security_audit', 'finishing'])
    graph.addConditionalEdge('security_audit', 'implementing', 'security_failed')
    const engine = new WorkflowEngine('wf-1', graph)
    engine.start()
    engine.passGate()
    engine.passGateWithCondition('security_failed')
    expect(engine.getCurrentPhase()).toBe('implementing')
  })

  it('pauses and resumes', () => {
    const engine = new WorkflowEngine('wf-1', createDefaultGraph())
    engine.start()
    engine.pause()
    expect(engine.getStatus()).toBe('paused')
    engine.resume()
    expect(engine.getStatus()).toBe('running')
  })
})
