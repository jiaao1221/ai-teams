import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { TeamsOrchestrator } from '../../src/lib/teams/orchestrator'
import type { DevTask } from '../../src/lib/teams/types'

describe('Teams Integration', () => {
  let orchestrator: TeamsOrchestrator
  const testWorktreeBase = '/tmp/test-integration-worktrees'

  beforeEach(() => {
    orchestrator = new TeamsOrchestrator({
      enableRealAgents: false,
      worktreeBasePath: testWorktreeBase,
    })
  })

  afterEach(() => {
    // 清理
    try {
      const { rmSync } = require('fs')
      rmSync(testWorktreeBase, { recursive: true, force: true })
    } catch {}
  })

  describe('完整工作流', () => {
    it('应该完成单个任务的完整生命周期', async () => {
      // 注册 Agent
      orchestrator.registerAgent({
        id: 'dev-001',
        type: 'developer',
        capabilities: ['typescript'],
        maxConcurrentTasks: 1,
      })

      orchestrator.registerAgent({
        id: 'rev-001',
        type: 'reviewer',
        capabilities: ['review'],
        maxConcurrentTasks: 2,
      })

      // 添加任务
      const task = orchestrator.addTask({
        id: 'task-001',
        title: '实现登录功能',
        description: '添加用户登录功能',
        targetFiles: ['src/auth/login.ts'],
        requiredCapabilities: ['typescript'],
        estimatedComplexity: 'M',
      })

      expect(orchestrator.getTask('task-001')?.status).toBe('pending')

      // 调度任务
      const assignments = await orchestrator.scheduleTasks()

      expect(assignments).toHaveLength(1)
      expect(assignments[0].taskId).toBe('task-001')
      expect(assignments[0].agentId).toBe('dev-001')

      // 模拟 Agent 完成开发
      orchestrator.startReview('task-001')
      expect(orchestrator.getTask('task-001')?.status).toBe('reviewing')

      // 模拟审查通过
      const reviewResult = await orchestrator.reviewTask('task-001', [
        { path: 'src/auth/login.ts', content: 'export function login() {}' },
        { path: 'tests/auth/login.test.ts', content: 'test("login", () => {})' },
      ])

      orchestrator.submitReview('task-001', reviewResult)

      // 任务应该完成
      expect(orchestrator.getTask('task-001')?.status).toBe('completed')
    })

    it('应该处理多个并行任务', async () => {
      // 注册多个 Dev Agent
      orchestrator.registerAgents([
        { id: 'dev-001', type: 'developer', capabilities: ['typescript'], maxConcurrentTasks: 1 },
        { id: 'dev-002', type: 'developer', capabilities: ['typescript'], maxConcurrentTasks: 1 },
      ])

      orchestrator.registerAgent({
        id: 'rev-001',
        type: 'reviewer',
        capabilities: ['review'],
        maxConcurrentTasks: 3,
      })

      // 添加多个任务
      orchestrator.addTask({
        id: 'task-001',
        title: '功能A',
        targetFiles: ['src/a.ts'],
        requiredCapabilities: ['typescript'],
      })
      orchestrator.addTask({
        id: 'task-002',
        title: '功能B',
        targetFiles: ['src/b.ts'],
        requiredCapabilities: ['typescript'],
      })
      orchestrator.addTask({
        id: 'task-003',
        title: '功能C',
        targetFiles: ['src/c.ts'],
        requiredCapabilities: ['typescript'],
      })

      // 调度所有任务
      const assignments = await orchestrator.scheduleTasks()

      expect(assignments.length).toBeGreaterThan(0)

      const status = orchestrator.getStatus()
      expect(status.runningTasks).toBeGreaterThan(0)
    })

    it('应该处理任务依赖', async () => {
      orchestrator.registerAgent({
        id: 'dev-001',
        type: 'developer',
        capabilities: ['typescript'],
        maxConcurrentTasks: 2,
      })

      // 添加依赖任务
      orchestrator.addTask({
        id: 'task-base',
        title: '基础功能',
        targetFiles: ['src/base.ts'],
        requiredCapabilities: ['typescript'],
      })
      orchestrator.addTask({
        id: 'task-dependent',
        title: '依赖功能',
        targetFiles: ['src/dependent.ts'],
        dependencies: ['task-base'],
        requiredCapabilities: ['typescript'],
      })

      // 第一次调度：应该只有基础任务
      const firstAssignments = await orchestrator.scheduleTasks()
      expect(firstAssignments).toHaveLength(1)
      expect(firstAssignments[0].taskId).toBe('task-base')

      // 完成基础任务
      orchestrator.completeTask('task-base')

      // 第二次调度：依赖任务应该可以执行
      const secondAssignments = await orchestrator.scheduleTasks()
      expect(secondAssignments).toHaveLength(1)
      expect(secondAssignments[0].taskId).toBe('task-dependent')
    })

    it('应该处理审查失败并重试', async () => {
      orchestrator.registerAgent({
        id: 'dev-001',
        type: 'developer',
        capabilities: ['typescript'],
        maxConcurrentTasks: 1,
      })

      orchestrator.addTask({
        id: 'task-001',
        title: '有问题功能',
        targetFiles: ['src/bad.ts'],
        requiredCapabilities: ['typescript'],
        maxRetries: 2,
      })

      // 调度任务
      await orchestrator.scheduleTasks()

      // 进入审查
      orchestrator.startReview('task-001')

      // 提交失败的审查
      orchestrator.submitReview('task-001', {
        passed: false,
        checks: {} as any,
        comments: [{ file: 'src/bad.ts', line: 1, severity: 'error', message: 'Bug!' }],
        summary: '有错误需要修复',
      })

      // 任务应该回到 pending 状态（等待重试）
      const task = orchestrator.getTask('task-001')
      expect(task?.status).toBe('pending')
      expect(task?.currentAttempt).toBe(1)
    })
  })

  describe('状态监控', () => {
    it('应该提供准确的统计信息', async () => {
      orchestrator.registerAgents([
        { id: 'dev-001', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 2 },
      ])

      orchestrator.addTask({ id: 't1', title: 'T1', targetFiles: ['a.ts'] })
      orchestrator.addTask({ id: 't2', title: 'T2', targetFiles: ['b.ts'] })
      orchestrator.addTask({ id: 't3', title: 'T3', targetFiles: ['c.ts'] })

      await orchestrator.scheduleTasks()
      orchestrator.completeTask('t1')

      const status = orchestrator.getStatus()

      expect(status.totalTasks).toBe(3)
      expect(status.completedTasks).toBe(1)
      expect(status.progress).toBeGreaterThan(0)
    })

    it('应该触发事件', async () => {
      const events: string[] = []

      orchestrator.on('taskAssigned', (data) => {
        events.push(`assigned:${data.taskId}`)
      })

      orchestrator.on('taskStatusChanged', (data) => {
        events.push(`status:${data.taskId}=${data.status}`)
      })

      orchestrator.registerAgent({
        id: 'dev-001',
        type: 'developer',
        capabilities: ['ts'],
        maxConcurrentTasks: 1,
      })

      orchestrator.addTask({ id: 't1', title: 'T1', targetFiles: ['a.ts'] })
      await orchestrator.scheduleTasks()

      expect(events).toContain('assigned:t1')
      expect(events.some(e => e.includes('status:t1=running'))).toBe(true)
    })
  })
})
