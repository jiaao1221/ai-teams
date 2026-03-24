import { describe, it, expect, vi, beforeEach } from 'vitest'
import { DashboardStore } from '../../src/lib/teams/dashboard-store'
import type { DevTask, AgentState } from '../../src/lib/teams/types'

describe('DashboardStore', () => {
  let store: DashboardStore

  beforeEach(() => {
    store = new DashboardStore()
  })

  describe('任务状态存储', () => {
    it('应该能添加和获取任务', () => {
      const task: DevTask = {
        id: 'task-1',
        title: '测试任务',
        description: '测试描述',
        targetFiles: ['src/test.ts'],
        dependencies: [],
        requiredCapabilities: [],
        priority: 5,
        estimatedComplexity: 'M',
        maxRetries: 2,
        status: 'pending',
        currentAttempt: 0,
        attempts: [],
        createdAt: new Date(),
      }

      store.addTask(task)

      const tasks = store.getAllTasks()
      expect(tasks).toHaveLength(1)
      expect(tasks[0].id).toBe('task-1')
    })

    it('应该能更新任务状态', () => {
      const task: DevTask = {
        id: 'task-1',
        title: '测试任务',
        description: '测试描述',
        targetFiles: ['src/test.ts'],
        dependencies: [],
        requiredCapabilities: [],
        priority: 5,
        estimatedComplexity: 'M',
        maxRetries: 2,
        status: 'pending',
        currentAttempt: 0,
        attempts: [],
        createdAt: new Date(),
      }

      store.addTask(task)
      store.updateTaskStatus('task-1', 'running')

      expect(store.getTask('task-1')?.status).toBe('running')
    })

    it('应该能按状态筛选任务', () => {
      const baseTask = {
        title: 'T',
        description: 'D',
        targetFiles: ['a.ts'],
        dependencies: [],
        requiredCapabilities: [],
        priority: 5,
        estimatedComplexity: 'M' as const,
        maxRetries: 2,
        currentAttempt: 0,
        attempts: [],
        createdAt: new Date(),
      }

      store.addTask({ ...baseTask, id: 't1', status: 'pending' })
      store.addTask({ ...baseTask, id: 't2', status: 'running' })
      store.addTask({ ...baseTask, id: 't3', status: 'completed' })

      expect(store.getTasksByStatus('pending')).toHaveLength(1)
      expect(store.getTasksByStatus('running')).toHaveLength(1)
      expect(store.getTasksByStatus('completed')).toHaveLength(1)
    })
  })

  describe('Agent状态存储', () => {
    it('应该能添加和获取Agent', () => {
      const agent: AgentState = {
        id: 'dev-001',
        type: 'developer',
        capabilities: ['typescript'],
        maxConcurrentTasks: 2,
        status: 'idle',
        currentTasks: [],
      }

      store.addAgent(agent)

      expect(store.getAgent('dev-001')?.id).toBe('dev-001')
      expect(store.getAllAgents()).toHaveLength(1)
    })

    it('应该能更新Agent状态', () => {
      const agent: AgentState = {
        id: 'dev-001',
        type: 'developer',
        capabilities: ['typescript'],
        maxConcurrentTasks: 2,
        status: 'idle',
        currentTasks: [],
      }

      store.addAgent(agent)
      store.updateAgentStatus('dev-001', 'busy', ['task-1'])

      const updated = store.getAgent('dev-001')
      expect(updated?.status).toBe('busy')
      expect(updated?.currentTasks).toContain('task-1')
    })
  })

  describe('实时更新', () => {
    it('应该在任务更新时触发回调', () => {
      const callback = vi.fn()
      store.subscribe(callback)

      const task: DevTask = {
        id: 'task-1',
        title: '测试任务',
        description: '测试描述',
        targetFiles: ['src/test.ts'],
        dependencies: [],
        requiredCapabilities: [],
        priority: 5,
        estimatedComplexity: 'M',
        maxRetries: 2,
        status: 'pending',
        currentAttempt: 0,
        attempts: [],
        createdAt: new Date(),
      }

      store.addTask(task)

      expect(callback).toHaveBeenCalledWith({
        type: 'task_added',
        data: expect.objectContaining({ id: 'task-1' }),
      })
    })

    it('应该能取消订阅', () => {
      const callback = vi.fn()
      const unsubscribe = store.subscribe(callback)

      unsubscribe()

      const task: DevTask = {
        id: 'task-1',
        title: '测试任务',
        description: '测试描述',
        targetFiles: ['src/test.ts'],
        dependencies: [],
        requiredCapabilities: [],
        priority: 5,
        estimatedComplexity: 'M',
        maxRetries: 2,
        status: 'pending',
        currentAttempt: 0,
        attempts: [],
        createdAt: new Date(),
      }

      store.addTask(task)

      expect(callback).not.toHaveBeenCalled()
    })
  })

  describe('历史记录', () => {
    it('应该记录状态变更历史', () => {
      store.addTask({
        id: 'task-1',
        title: '测试任务',
        description: '测试描述',
        targetFiles: ['src/test.ts'],
        dependencies: [],
        requiredCapabilities: [],
        priority: 5,
        estimatedComplexity: 'M',
        maxRetries: 2,
        status: 'pending',
        currentAttempt: 0,
        attempts: [],
        createdAt: new Date(),
      })

      store.updateTaskStatus('task-1', 'running')
      store.updateTaskStatus('task-1', 'reviewing')
      store.updateTaskStatus('task-1', 'completed')

      const history = store.getTaskHistory('task-1')
      expect(history).toHaveLength(4) // created + 3 updates
      expect(history[1].status).toBe('running')
      expect(history[2].status).toBe('reviewing')
      expect(history[3].status).toBe('completed')
    })
  })

  describe('统计信息', () => {
    it('应该能获取完整的仪表板统计', () => {
      const baseTask = {
        title: 'T',
        description: 'D',
        targetFiles: ['a.ts'],
        dependencies: [],
        requiredCapabilities: [],
        priority: 5,
        estimatedComplexity: 'M' as const,
        maxRetries: 2,
        currentAttempt: 0,
        attempts: [],
        createdAt: new Date(),
      }

      store.addTask({ ...baseTask, id: 't1', status: 'pending' })
      store.addTask({ ...baseTask, id: 't2', status: 'running' })
      store.addTask({ ...baseTask, id: 't3', status: 'completed' })

      store.addAgent({ id: 'dev-001', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 2, status: 'busy', currentTasks: ['t2'] })
      store.addAgent({ id: 'dev-002', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 2, status: 'idle', currentTasks: [] })

      const stats = store.getDashboardStats()

      expect(stats.tasks.total).toBe(3)
      expect(stats.tasks.pending).toBe(1)
      expect(stats.tasks.running).toBe(1)
      expect(stats.tasks.completed).toBe(1)
      expect(stats.agents.total).toBe(2)
      expect(stats.agents.idle).toBe(1)
      expect(stats.agents.busy).toBe(1)
      expect(stats.progress).toBe(33.33)
    })
  })

  describe('SSE事件生成', () => {
    it('应该能生成SSE格式的事件', () => {
      const event = store.createSSEEvent('task_update', { id: 't1', status: 'running' })

      expect(event).toContain('event: task_update')
      expect(event).toContain('data:')
      expect(event).toContain('"id":"t1"')
      expect(event).toContain('"status":"running"')
    })
  })
})
