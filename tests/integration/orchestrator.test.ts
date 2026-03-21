import { describe, it, expect } from 'vitest'
import { PhaseGraph } from '@/lib/orchestrator/phase-graph'
import { WorkflowEngine } from '@/lib/orchestrator/engine'
import { TaskScheduler } from '@/lib/orchestrator/scheduler'
import { GateChecker } from '@/lib/orchestrator/gates'
import { RetryTracker } from '@/lib/orchestrator/retry'
import { SubWorkflowManager } from '@/lib/orchestrator/sub-workflow'
import { ConflictDetector } from '@/lib/orchestrator/conflict-detector'
import { BranchManager } from '@/lib/orchestrator/branch-manager'
import { MergeGateEvaluator } from '@/lib/orchestrator/merge-gate'
import { SecurityAuditPipeline } from '@/lib/orchestrator/security-audit'
import { MetricsCollector } from '@/lib/orchestrator/metrics'
import { ReleasePlanner } from '@/lib/orchestrator/release-planner'
import { CrossWorkflowTracker } from '@/lib/orchestrator/cross-workflow'
import { PHASE_ORDER, GATE_TEMPLATES } from '@/lib/orchestrator/types'

describe('Orchestrator Integration', () => {
  it('full V2 workflow: brainstorming through finishing with security loop', () => {
    const graph = new PhaseGraph()
    // 10-phase sequence: brainstorming → ui_design → planning → detailed_design → implementing → security_audit → finishing → delivery → operations → iteration
    graph.addSequence(['brainstorming', 'ui_design', 'planning', 'detailed_design', 'implementing', 'security_audit', 'finishing'])
    // conditional back-edge: security_audit --security_failed--> implementing
    graph.addConditionalEdge('security_audit', 'implementing', 'security_failed')
    const engine = new WorkflowEngine('wf-1', graph)
    const metrics = new MetricsCollector()

    engine.start()
    metrics.startPhase('brainstorming')
    expect(engine.getCurrentPhase()).toBe('brainstorming')

    // brainstorming → ui_design
    engine.passGate()
    metrics.endPhase('brainstorming')
    metrics.startPhase('ui_design')
    expect(engine.getCurrentPhase()).toBe('ui_design')

    // ui_design → planning
    engine.passGate()
    metrics.endPhase('ui_design')
    expect(engine.getCurrentPhase()).toBe('planning')

    // planning → detailed_design
    engine.passGate()
    expect(engine.getCurrentPhase()).toBe('detailed_design')

    // detailed_design → implementing
    engine.passGate()
    expect(engine.getCurrentPhase()).toBe('implementing')

    // implementing → security_audit
    engine.passGate()
    expect(engine.getCurrentPhase()).toBe('security_audit')

    // security fails — loop back to implementing
    const tracker = new RetryTracker()
    tracker.recordFailure('gate:sec', 'CVE-001')
    expect(tracker.canRetry('gate:sec', 'CVE-001')).toBe(true)
    engine.passGateWithCondition('security_failed')
    expect(engine.getCurrentPhase()).toBe('implementing')

    // fix and re-enter security_audit
    engine.passGate()
    expect(engine.getCurrentPhase()).toBe('security_audit')

    // security passes → finishing
    engine.passGate()
    expect(engine.getCurrentPhase()).toBe('finishing')

    engine.complete()
    expect(engine.getStatus()).toBe('completed')
  })

  it('parallel development with conflict detection and merge gates', () => {
    const detector = new ConflictDetector()
    const branchMgr = new BranchManager()
    const mergeGate = new MergeGateEvaluator(80)

    // two engineers work in parallel on different files
    branchMgr.create('SR-001', 'engineer-a')
    branchMgr.create('SR-002', 'engineer-b')
    detector.declareIntent('engineer-a', ['src/auth/login.ts'])
    detector.declareIntent('engineer-b', ['src/chat/message.ts'])
    expect(detector.hasConflict('engineer-b')).toBe(false)

    // engineer-a finishes and passes merge gate
    const result = mergeGate.evaluate({
      lintPassed: true,
      typeCheckPassed: true,
      testsPassed: true,
      coverageMet: true,
      coveragePercent: 85,
      securityPassed: true,
      buildPassed: true,
      reviewApproved: true,
    })
    expect(result.passed).toBe(true)
    expect(result.failures).toHaveLength(0)

    detector.release('engineer-a')
    branchMgr.markMerged('SR-001')

    expect(branchMgr.getMerged()).toHaveLength(1)
    expect(branchMgr.getActive()).toHaveLength(1)
  })

  it('sub-workflow convergence for microservice project', () => {
    const subMgr = new SubWorkflowManager('parent-run')
    const crossTracker = new CrossWorkflowTracker()

    const userSvc = subMgr.createChild('user-service')
    const chatSvc = subMgr.createChild('chat-service')
    const gateway = subMgr.createChild('api-gateway')

    crossTracker.addDependency('api-gateway', 'user-service')
    crossTracker.addDependency('api-gateway', 'chat-service')

    // gateway is blocked until both deps complete
    expect(crossTracker.isBlocked('api-gateway')).toBe(true)

    subMgr.updateStatus(userSvc.id, 'completed')
    crossTracker.markCompleted('user-service')
    expect(crossTracker.isBlocked('api-gateway')).toBe(true)

    subMgr.updateStatus(chatSvc.id, 'completed')
    crossTracker.markCompleted('chat-service')

    // gateway is now unblocked
    expect(crossTracker.isBlocked('api-gateway')).toBe(false)

    subMgr.updateStatus(gateway.id, 'completed')
    expect(subMgr.isConverged()).toBe(true)
  })

  it('security audit pipeline with gate template', () => {
    const conditions = GateChecker.fromTemplate('security_gate')
    // all conditions start unmet → failed
    expect(GateChecker.evaluate(conditions)).toBe('failed')

    const audit = new SecurityAuditPipeline()
    const result = audit.evaluate({
      sast: { passed: true, findings: [] },
      sca: { passed: true, findings: [] },
      secretScan: { passed: true, findings: [] },
    })
    expect(result.passed).toBe(true)
    expect(result.totalFindings).toBe(0)

    // mark all three security conditions met
    let updated = GateChecker.markConditionMet(conditions, 'sast_passed')
    updated = GateChecker.markConditionMet(updated, 'sca_passed')
    updated = GateChecker.markConditionMet(updated, 'secret_scan_passed')
    expect(GateChecker.evaluate(updated)).toBe('passed')
  })

  it('release planning with task scheduling', () => {
    const planner = new ReleasePlanner()
    planner.createRelease('v1.0', [
      { id: 'S-001', title: 'Auth system', priority: 9 },
      { id: 'S-002', title: 'Chat feature', priority: 7 },
      { id: 'S-003', title: 'Admin panel', priority: 5 },
    ])

    const stories = planner.getPrioritizedStories('v1.0')
    expect(stories[0].id).toBe('S-001')
    expect(stories[1].id).toBe('S-002')
    expect(stories[2].id).toBe('S-003')

    // S-002 and S-003 depend on S-001
    const tasks = stories.map((s, i) => ({
      id: s.id,
      status: 'pending' as const,
      dependsOn: i > 0 ? [stories[0].id] : [],
    }))
    const scheduler = new TaskScheduler(tasks)
    // only S-001 has no deps → it's the only ready task
    expect(scheduler.getReady().map(t => t.id)).toEqual(['S-001'])
  })

  it('metrics collection across full workflow', () => {
    const metrics = new MetricsCollector()
    metrics.recordTokenUsage('pm-agent', 'anthropic', 5000, 2000)
    metrics.recordTokenUsage('architect-agent', 'anthropic', 8000, 3000)
    metrics.recordTokenUsage('engineer-agent', 'anthropic', 3000, 1500)
    metrics.recordGateResult('gate:design', true)
    metrics.recordGateResult('gate:merge', true)
    metrics.recordGateResult('gate:merge', false)
    metrics.recordGateResult('gate:merge', true)

    const summary = metrics.getSummary()
    // 5000+2000 + 8000+3000 + 3000+1500 = 22500
    expect(summary.totalTokens).toBe(22500)
    // 1 (gate:design) + 3 (gate:merge) = 4
    expect(summary.totalGateChecks).toBe(4)
    // 1 failure out of 4 checks = 0.25
    expect(summary.reworkRatio).toBeCloseTo(0.25, 1)
  })

  it('PHASE_ORDER has 10 phases', () => {
    expect(PHASE_ORDER).toHaveLength(10)
    expect(PHASE_ORDER[0]).toBe('brainstorming')
    expect(PHASE_ORDER[9]).toBe('iteration')
  })

  it('GATE_TEMPLATES has merge_gate and security_gate', () => {
    expect(GATE_TEMPLATES.merge_gate.conditions).toHaveLength(4)
    expect(GATE_TEMPLATES.security_gate.conditions).toHaveLength(3)
  })
})
