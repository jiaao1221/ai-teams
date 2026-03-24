import { describe, it, expect, vi, beforeEach } from 'vitest'
import { TeamsOrchestrator } from '../../src/lib/teams/orchestrator'
import type { DevTask, AgentConfig } from '../../src/lib/teams/types'

describe('TeamsOrchestrator', () => {
  let orchestrator: TeamsOrchestrator

  beforeEach(() => {
    orchestrator = new TeamsOrchestrator()
  })

  describe('初始化与配置', () => {
    it('应该能注册Agent', () => {
      orchestrator.registerAgent({
        id: 'dev-001',
        type: 'developer',
        capabilities: ['typescript'],
        maxConcurrentTasks: 2,
      })

      expect(orchestrator.getAgents()).toHaveLength(1)
    })

    it('应该能批量注册Agent', () => {
      orchestrator.registerAgents([
        { id: 'dev-001', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 1 },
        { id: 'dev-002', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 1 },
        { id: 'rev-001', type: 'reviewer', capabilities: ['review'], maxConcurrentTasks: 3 },
      ])

      expect(orchestrator.getAgents()).toHaveLength(3)
      expect(orchestrator.getAgentsByType('developer')).toHaveLength(2)
      expect(orchestrator.getAgentsByType('reviewer')).toHaveLength(1)
    })

    it('应该能添加任务', () => {
      orchestrator.addTask({
        id: 'task-1',
        title: '实现功能A',
        description: '添加新功能',
        targetFiles: ['src/feature.ts'],
      })

      expect(orchestrator.getPendingTasks()).toHaveLength(1)
    })
  })

  describe('任务调度', () => {
    beforeEach(() => {
      orchestrator.registerAgents([
        { id: 'dev-001', type: 'developer', capabilities: ['typescript'], maxConcurrentTasks: 1 },
        { id: 'rev-001', type: 'reviewer', capabilities: ['review'], maxConcurrentTasks: 2 },
      ])
    })

    it('应该自动调度就绪任务', async () => {
      orchestrator.addTask({
        id: 'task-1',
        title: '实现功能A',
        targetFiles: ['src/feature.ts'],
        requiredCapabilities: ['typescript'],
      })

      const scheduled = await orchestrator.scheduleTasks()

      expect(scheduled).toHaveLength(1)
      expect(scheduled[0].taskId).toBe('task-1')
      expect(scheduled[0].agentId).toBe('dev-001')
    })

    it('不应该调度依赖未完成的任务', async () => {
      orchestrator.addTask({
        id: 'task-1',
        title: '基础功能',
        targetFiles: ['src/base.ts'],
        requiredCapabilities: ['typescript'],
      })
      orchestrator.addTask({
        id: 'task-2',
        title: '依赖功能',
        targetFiles: ['src/dependent.ts'],
        requiredCapabilities: ['typescript'],
        dependencies: ['task-1'],
      })

      const scheduled = await orchestrator.scheduleTasks()

      expect(scheduled).toHaveLength(1)
      expect(scheduled[0].taskId).toBe('task-1')
    })

    it('应该在依赖完成后调度依赖任务', async () => {
      orchestrator.addTask({
        id: 'task-1',
        title: '基础功能',
        targetFiles: ['src/base.ts'],
        requiredCapabilities: ['typescript'],
      })
      orchestrator.addTask({
        id: 'task-2',
        title: '依赖功能',
        targetFiles: ['src/dependent.ts'],
        requiredCapabilities: ['typescript'],
        dependencies: ['task-1'],
      })

      // 第一个调度
      await orchestrator.scheduleTasks()

      // 完成第一个任务
      orchestrator.completeTask('task-1')

      // 重新调度
      const scheduled = await orchestrator.scheduleTasks()

      expect(scheduled.some(s => s.taskId === 'task-2')).toBe(true)
    })

    it('不应该给没有所需能力的Agent分配任务', async () => {
      orchestrator.addTask({
        id: 'task-1',
        title: 'Python功能',
        targetFiles: ['src/script.py'],
        requiredCapabilities: ['python'],
      })

      const scheduled = await orchestrator.scheduleTasks()

      expect(scheduled).toHaveLength(0)
    })
  })

  describe('任务生命周期', () => {
    beforeEach(() => {
      orchestrator.registerAgent({
        id: 'dev-001',
        type: 'developer',
        capabilities: ['typescript'],
        maxConcurrentTasks: 1,
      })
    })

    it('任务应该经历完整的生命周期', async () => {
      orchestrator.addTask({
        id: 'task-1',
        title: '实现功能',
        targetFiles: ['src/feature.ts'],
        requiredCapabilities: ['typescript'],
      })

      // 调度
      await orchestrator.scheduleTasks()
      expect(orchestrator.getTask('task-1')?.status).toBe('running')

      // 标记为审查中
      orchestrator.startReview('task-1')
      expect(orchestrator.getTask('task-1')?.status).toBe('reviewing')

      // 完成
      orchestrator.completeTask('task-1')
      expect(orchestrator.getTask('task-1')?.status).toBe('completed')
    })

    it('任务失败后应该重试', async () => {
      orchestrator.addTask({
        id: 'task-1',
        title: '实现功能',
        targetFiles: ['src/feature.ts'],
        requiredCapabilities: ['typescript'],
        maxRetries: 2,
      })

      await orchestrator.scheduleTasks()
      expect(orchestrator.getTask('task-1')?.currentAttempt).toBe(1)

      // 失败
      orchestrator.failTask('task-1', '测试失败')
      expect(orchestrator.getTask('task-1')?.status).toBe('pending') // 重试
      expect(orchestrator.getTask('task-1')?.currentAttempt).toBe(1)

      // 重新调度（重试）
      await orchestrator.scheduleTasks()
      expect(orchestrator.getTask('task-1')?.currentAttempt).toBe(2)
    })

    it('超过最大重试次数后标记为失败', async () => {
      orchestrator.addTask({
        id: 'task-1',
        title: '实现功能',
        targetFiles: ['src/feature.ts'],
        requiredCapabilities: ['typescript'],
        maxRetries: 1,
      })

      await orchestrator.scheduleTasks()
      orchestrator.failTask('task-1', '第一次失败')
      await orchestrator.scheduleTasks()
      orchestrator.failTask('task-1', '第二次失败')

      expect(orchestrator.getTask('task-1')?.status).toBe('failed')
    })
  })

  describe('代码审查流程', () => {
    beforeEach(() => {
      orchestrator.registerAgents([
        { id: 'dev-001', type: 'developer', capabilities: ['typescript'], maxConcurrentTasks: 1 },
        { id: 'rev-001', type: 'reviewer', capabilities: ['review'], maxConcurrentTasks: 2 },
      ])
    })

    it('开发完成后应该触发审查', async () => {
      orchestrator.addTask({
        id: 'task-1',
        title: '实现功能',
        targetFiles: ['src/feature.ts'],
        requiredCapabilities: ['typescript'],
      })

      await orchestrator.scheduleTasks()
      orchestrator.startReview('task-1')

      // 审查通过
      const reviewPassed = orchestrator.submitReview('task-1', {
        passed: true,
        checks: {} as any,
        comments: [],
        summary: 'LGTM',
      })

      expect(reviewPassed).toBe(true)
      expect(orchestrator.getTask('task-1')?.status).toBe('completed')
    })

    it('审查失败应该返回修改', async () => {
      orchestrator.addTask({
        id: 'task-1',
        title: '实现功能',
        targetFiles: ['src/feature.ts'],
        requiredCapabilities: ['typescript'],
      })

      await orchestrator.scheduleTasks()
      orchestrator.startReview('task-1')

      // 审查失败
      const reviewPassed = orchestrator.submitReview('task-1', {
        passed: false,
        checks: {} as any,
        comments: [{ file: 'src/feature.ts', line: 1, severity: 'error', message: 'Bug' }],
        summary: '需要修改',
      })

      expect(reviewPassed).toBe(false)
      expect(orchestrator.getTask('task-1')?.status).toBe('pending') // 返回修改
    })
  })

  describe('事件监听', () => {
    it('应该触发任务状态变更事件', async () => {
      const events: string[] = []
      orchestrator.on('taskStatusChanged', (data) => {
        events.push(`${data.taskId}:${data.status}`)
      })

      orchestrator.registerAgent({ id: 'dev-001', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 1 })
      orchestrator.addTask({ id: 'task-1', title: 'T', targetFiles: ['a.ts'] })

      await orchestrator.scheduleTasks()

      expect(events).toContain('task-1:running')
    })
  })

  describe('统计与状态', () => {
    it('应该返回正确的整体状态', async () => {
      orchestrator.registerAgents([
        { id: 'dev-001', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 2 },
      ])
      orchestrator.addTask({ id: 't1', title: 'T1', targetFiles: ['a.ts'] })
      orchestrator.addTask({ id: 't2', title: 'T2', targetFiles: ['b.ts'] })

      await orchestrator.scheduleTasks()

      const status = orchestrator.getStatus()

      expect(status.totalTasks).toBe(2)
      expect(status.runningTasks).toBe(2) // Agent容量为2，可以同时运行2个任务
      expect(status.agents.idle).toBe(0)
      expect(status.agents.busy).toBe(1)
    })
  })
})
