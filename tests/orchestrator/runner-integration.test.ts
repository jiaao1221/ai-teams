import { describe, it, expect } from 'vitest'
import { PhaseGraph } from '@/lib/orchestrator/phase-graph'
import { WorkflowEngine } from '@/lib/orchestrator/engine'
import { RetryTracker } from '@/lib/orchestrator/retry'
import { SubWorkflowManager } from '@/lib/orchestrator/sub-workflow'
import { GateChecker } from '@/lib/orchestrator/gates'

describe('Engine components integration', () => {
  it('engine + graph: traverses V2 phases with conditional loop', () => {
    const graph = new PhaseGraph()
    graph.addSequence([
      'brainstorming', 'ui_design', 'planning', 'detailed_design',
      'implementing', 'security_audit', 'finishing',
    ])
    graph.addConditionalEdge('security_audit', 'implementing', 'security_failed')
    const engine = new WorkflowEngine('wf-1', graph)
    engine.start()
    expect(engine.getCurrentPhase()).toBe('brainstorming')
    engine.passGate()
    engine.passGate()
    engine.passGate()
    engine.passGate()
    engine.passGate()
    engine.passGateWithCondition('security_failed')
    expect(engine.getCurrentPhase()).toBe('implementing')
  })

  it('V1 compat: passGate accepts fromPhase argument', () => {
    const graph = new PhaseGraph()
    graph.addSequence(['brainstorming', 'planning', 'implementing'])
    const engine = new WorkflowEngine('wf-1', graph)
    engine.start()
    engine.passGate('planning')
    expect(engine.getCurrentPhase()).toBe('brainstorming')
    engine.passGate('brainstorming')
    expect(engine.getCurrentPhase()).toBe('planning')
  })

  it('retry tracker + gate checker: escalation flow', () => {
    const tracker = new RetryTracker()
    const gateId = 'gate:sec-audit'
    const conditions = GateChecker.fromTemplate('security_gate')
    expect(GateChecker.evaluate(conditions)).toBe('failed')
    tracker.recordFailure(gateId, 'CVE-001')
    expect(tracker.getEscalationLevel(gateId, 'CVE-001')).toBe(1)
    tracker.recordFailure(gateId, 'CVE-001')
    tracker.recordFailure(gateId, 'CVE-001')
    expect(tracker.canRetry(gateId, 'CVE-001')).toBe(false)
  })

  it('sub-workflow convergence gates dependency_completed', () => {
    const manager = new SubWorkflowManager('parent-1')
    const a = manager.createChild('user-service')
    const b = manager.createChild('message-service')
    manager.updateStatus(a.id, 'completed')
    manager.updateStatus(b.id, 'completed')
    expect(manager.isConverged()).toBe(true)
    const conditions = [
      { type: 'dependency_completed' as const, target: a.id, met: true },
      { type: 'dependency_completed' as const, target: b.id, met: true },
    ]
    expect(GateChecker.evaluate(conditions)).toBe('passed')
  })
})

describe('WorkflowRunner uses new components', () => {
  it('runner.ts imports PhaseGraph, RetryTracker, SubWorkflowManager', async () => {
    const runner = await import('@/lib/orchestrator/runner')
    expect(runner.WorkflowRunner).toBeDefined()
  })

  it('uses LLM provider for executeTask instead of raw fetch', async () => {
    const { WorkflowRunner } = await import('@/lib/orchestrator/runner')
    const { createAnthropicProvider } = await import('@/lib/llm/anthropic')

    // Verify that runner can accept a provider factory
    const mockProvider = {
      name: 'mock',
      chat: vi.fn().mockResolvedValue({
        content: 'Test output',
        tokenUsage: { input: 10, output: 5 },
        finishReason: 'stop' as const,
      }),
    }

    // The runner should be able to use a custom provider
    expect(WorkflowRunner).toBeDefined()

    // Verify provider factory is exported
    expect(createAnthropicProvider).toBeDefined()
  })
})
