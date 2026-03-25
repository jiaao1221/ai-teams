import { describe, it, expect, vi, beforeEach } from 'vitest'
import { TeamsScheduler, createDevTask, TaskStatus } from '../../src/lib/teams/scheduler'
import type { DevTask, AgentConfig } from '../../src/lib/teams/types'

describe('TeamsScheduler', () => {
  let scheduler: TeamsScheduler

  beforeEach(() => {
    scheduler = new TeamsScheduler()
  })

  describe('任务管理', () => {
    it('应该能添加任务到队列', () => {
      const task = createDevTask({
        id: 'task-1',
        title: '实现用户认证',
        description: '添加登录功能',
        targetFiles: ['src/auth.ts'],
      })

      scheduler.addTask(task)
      const pending = scheduler.getPendingTasks()

      expect(pending).toHaveLength(1)
      expect(pending[0].id).toBe('task-1')
      expect(pending[0].status).toBe('pending')
    })

    it('应该能获取就绪任务（依赖已完成）', () => {
      const task1 = createDevTask({
        id: 'task-1',
        title: '基础配置',
        targetFiles: ['src/config.ts'],
      })
      const task2 = createDevTask({
        id: 'task-2',
        title: '依赖功能',
        targetFiles: ['src/feature.ts'],
        dependencies: ['task-1'],
      })

      scheduler.addTask(task1)
      scheduler.addTask(task2)

      const ready = scheduler.getReadyTasks()
      expect(ready).toHaveLength(1)
      expect(ready[0].id).toBe('task-1')
    })

    it('任务完成后依赖任务应该变为就绪', () => {
      const task1 = createDevTask({ id: 'task-1', title: 'T1', targetFiles: ['a.ts'] })
      const task2 = createDevTask({ id: 'task-2', title: 'T2', targetFiles: ['b.ts'], dependencies: ['task-1'] })

      scheduler.addTask(task1)
      scheduler.addTask(task2)

      scheduler.markCompleted('task-1')

      const ready = scheduler.getReadyTasks()
      expect(ready).toHaveLength(1)
      expect(ready[0].id).toBe('task-2')
    })
  })

  describe('Agent分配', () => {
    it('应该能注册Agent', () => {
      const agent: AgentConfig = {
        id: 'dev-001',
        type: 'developer',
        capabilities: ['typescript', 'react'],
        maxConcurrentTasks: 1,
      }

      scheduler.registerAgent(agent)
      const agents = scheduler.getAvailableAgents()

      expect(agents).toHaveLength(1)
      expect(agents[0].id).toBe('dev-001')
    })

    it('应该将任务分配给空闲Agent', () => {
      const agent: AgentConfig = {
        id: 'dev-001',
        type: 'developer',
        capabilities: ['typescript'],
        maxConcurrentTasks: 1,
      }
      const task = createDevTask({
        id: 'task-1',
        title: 'TS开发',
        targetFiles: ['src/test.ts'],
        requiredCapabilities: ['typescript'],
      })

      scheduler.registerAgent(agent)
      scheduler.addTask(task)

      const assignment = scheduler.assignTask()

      expect(assignment).not.toBeNull()
      expect(assignment?.task.id).toBe('task-1')
      expect(assignment?.agent.id).toBe('dev-001')
    })

    it('Agent忙时不应该分配新任务', () => {
      const agent: AgentConfig = {
        id: 'dev-001',
        type: 'developer',
        capabilities: ['typescript'],
        maxConcurrentTasks: 1,
      }
      scheduler.registerAgent(agent)

      scheduler.addTask(createDevTask({ id: 'task-1', title: 'T1', targetFiles: ['a.ts'] }))
      scheduler.addTask(createDevTask({ id: 'task-2', title: 'T2', targetFiles: ['b.ts'] }))

      scheduler.assignTask() // 分配第一个
      const second = scheduler.assignTask() // 尝试分配第二个

      expect(second).toBeNull()
    })
  })

  describe('状态流转', () => {
    it('任务应该经历正确的状态流转', () => {
      const task = createDevTask({ id: 'task-1', title: 'T1', targetFiles: ['a.ts'] })
      scheduler.addTask(task)

      expect(scheduler.getTaskStatus('task-1')).toBe('pending')

      scheduler.markRunning('task-1', 'dev-001')
      expect(scheduler.getTaskStatus('task-1')).toBe('running')
      expect(scheduler.getTaskAgent('task-1')).toBe('dev-001')

      scheduler.markReviewing('task-1')
      expect(scheduler.getTaskStatus('task-1')).toBe('reviewing')

      scheduler.markCompleted('task-1')
      expect(scheduler.getTaskStatus('task-1')).toBe('completed')
    })

    it('任务失败后应该可以被重试', () => {
      const task = createDevTask({ id: 'task-1', title: 'T1', targetFiles: ['a.ts'], maxRetries: 2 })
      scheduler.addTask(task)

      scheduler.markFailed('task-1', '测试失败')

      expect(scheduler.getTaskStatus('task-1')).toBe('pending') // 自动重试
      expect(scheduler.getTaskRetries('task-1')).toBe(1)
    })

    it('超过最大重试次数后任务标记为失败', () => {
      const task = createDevTask({ id: 'task-1', title: 'T1', targetFiles: ['a.ts'], maxRetries: 1 })
      scheduler.addTask(task)

      scheduler.markFailed('task-1', '第一次失败')
      scheduler.markFailed('task-1', '第二次失败')

      expect(scheduler.getTaskStatus('task-1')).toBe('failed')
    })
  })

  describe('进度报告', () => {
    it('应该能获取整体进度统计', () => {
      scheduler.addTask(createDevTask({ id: 't1', title: 'T1', targetFiles: ['a.ts'] }))
      scheduler.addTask(createDevTask({ id: 't2', title: 'T2', targetFiles: ['b.ts'] }))
      scheduler.addTask(createDevTask({ id: 't3', title: 'T3', targetFiles: ['c.ts'] }))

      scheduler.markRunning('t1', 'dev-001')
      scheduler.markCompleted('t2')

      const stats = scheduler.getStats()

      expect(stats.total).toBe(3)
      expect(stats.pending).toBe(1)
      expect(stats.running).toBe(1)
      expect(stats.completed).toBe(1)
      expect(stats.progress).toBe(33.33) // 1 completed / 3 total
    })

    it('应该能按优先级排序任务', () => {
      scheduler.addTask(createDevTask({ id: 'low', title: 'Low', targetFiles: ['a.ts'], priority: 1 }))
      scheduler.addTask(createDevTask({ id: 'high', title: 'High', targetFiles: ['b.ts'], priority: 10 }))
      scheduler.addTask(createDevTask({ id: 'mid', title: 'Mid', targetFiles: ['c.ts'], priority: 5 }))

      const ready = scheduler.getReadyTasks()

      expect(ready[0].id).toBe('high')
      expect(ready[1].id).toBe('mid')
      expect(ready[2].id).toBe('low')
    })
  })
})
