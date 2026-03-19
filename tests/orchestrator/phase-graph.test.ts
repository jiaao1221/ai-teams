import { describe, it, expect } from 'vitest'
import { PhaseGraph } from '@/lib/orchestrator/phase-graph'
import type { WorkflowPhase } from '@/lib/orchestrator/types'

describe('PhaseGraph', () => {
  it('builds a linear graph from phase list', () => {
    const graph = new PhaseGraph()
    graph.addSequence(['brainstorming', 'planning', 'implementing', 'finishing'])
    expect(graph.getNext('brainstorming')).toEqual(['planning'])
    expect(graph.getNext('finishing')).toEqual([])
  })

  it('supports conditional branching', () => {
    const graph = new PhaseGraph()
    graph.addSequence(['implementing', 'security_audit', 'finishing'])
    graph.addConditionalEdge('security_audit', 'implementing', 'security_failed')
    const next = graph.getNext('security_audit')
    expect(next).toContain('finishing')
    const conditionalNext = graph.getConditionalNext('security_audit', 'security_failed')
    expect(conditionalNext).toBe('implementing')
  })

  it('supports parallel branches', () => {
    const graph = new PhaseGraph()
    graph.addParallelBranches('detailed_design', ['implementing', 'implementing', 'implementing'], 'finishing')
    expect(graph.getNext('detailed_design')).toHaveLength(3)
    expect(graph.getConvergencePoint('detailed_design')).toBe('finishing')
  })

  it('detects cycles', () => {
    const graph = new PhaseGraph()
    graph.addSequence(['brainstorming', 'planning', 'implementing'])
    graph.addConditionalEdge('implementing', 'brainstorming', 'restart')
    expect(graph.hasCycle()).toBe(true)
  })

  it('validates phase exists', () => {
    const graph = new PhaseGraph()
    expect(() => graph.getNext('nonexistent' as WorkflowPhase)).toThrow()
  })
})
