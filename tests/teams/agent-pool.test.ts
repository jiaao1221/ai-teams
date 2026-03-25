import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AgentPool } from '../../src/lib/teams/agent-pool'
import type { AgentConfig, DevTask } from '../../src/lib/teams/types'

describe('AgentPool', () => {
  let pool: AgentPool

  beforeEach(() => {
    pool = new AgentPool()
  })

  describe('Agent注册与管理', () => {
    it('应该能注册Agent', () => {
      const agent: AgentConfig = {
        id: 'dev-001',
        type: 'developer',
        capabilities: ['typescript', 'react'],
        maxConcurrentTasks: 2,
      }

      pool.register(agent)

      expect(pool.get('dev-001')).toBeDefined()
      expect(pool.get('dev-001')?.status).toBe('idle')
    })

    it('不应该允许重复的Agent ID', () => {
      const agent: AgentConfig = {
        id: 'dev-001',
        type: 'developer',
        capabilities: ['typescript'],
        maxConcurrentTasks: 1,
      }

      pool.register(agent)

      expect(() => pool.register(agent)).toThrow('Agent dev-001 already exists')
    })

    it('应该能获取所有Agent', () => {
      pool.register({ id: 'dev-001', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 1 })
      pool.register({ id: 'dev-002', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 1 })
      pool.register({ id: 'rev-001', type: 'reviewer', capabilities: ['review'], maxConcurrentTasks: 3 })

      expect(pool.getAll()).toHaveLength(3)
    })

    it('应该能按类型筛选Agent', () => {
      pool.register({ id: 'dev-001', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 1 })
      pool.register({ id: 'dev-002', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 1 })
      pool.register({ id: 'rev-001', type: 'reviewer', capabilities: ['review'], maxConcurrentTasks: 3 })

      expect(pool.getByType('developer')).toHaveLength(2)
      expect(pool.getByType('reviewer')).toHaveLength(1)
    })

    it('应该能注销Agent', () => {
      pool.register({ id: 'dev-001', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 1 })

      pool.unregister('dev-001')

      expect(pool.get('dev-001')).toBeUndefined()
    })
  })

  describe('任务分配', () => {
    it('应该为任务分配合适的Agent', () => {
      pool.register({
        id: 'dev-001',
        type: 'developer',
        capabilities: ['typescript', 'react'],
        maxConcurrentTasks: 1,
      })

      const task: Partial<DevTask> = {
        id: 'task-1',
        requiredCapabilities: ['typescript'],
        estimatedComplexity: 'M',
      }

      const agent = pool.findAgentForTask(task as DevTask)

      expect(agent?.id).toBe('dev-001')
    })

    it('不应该分配没有所需能力的Agent', () => {
      pool.register({
        id: 'dev-001',
        type: 'developer',
        capabilities: ['python'],
        maxConcurrentTasks: 1,
      })

      const task: Partial<DevTask> = {
        id: 'task-1',
        requiredCapabilities: ['typescript'],
        estimatedComplexity: 'M',
      }

      const agent = pool.findAgentForTask(task as DevTask)

      expect(agent).toBeUndefined()
    })

    it('不应该分配已经满负荷的Agent', () => {
      pool.register({
        id: 'dev-001',
        type: 'developer',
        capabilities: ['typescript'],
        maxConcurrentTasks: 1,
      })

      const task1: Partial<DevTask> = {
        id: 'task-1',
        requiredCapabilities: ['typescript'],
        estimatedComplexity: 'M',
      }
      const task2: Partial<DevTask> = {
        id: 'task-2',
        requiredCapabilities: ['typescript'],
        estimatedComplexity: 'M',
      }

      pool.assignTask('dev-001', 'task-1')
      const agent = pool.findAgentForTask(task2 as DevTask)

      expect(agent).toBeUndefined()
    })

    it('应该按复杂度选择有足够容量的Agent', () => {
      pool.register({
        id: 'dev-001',
        type: 'developer',
        capabilities: ['typescript'],
        maxConcurrentTasks: 1, // 小容量
      })
      pool.register({
        id: 'dev-002',
        type: 'developer',
        capabilities: ['typescript'],
        maxConcurrentTasks: 5, // 大容量
      })

      // XL复杂度任务应该分配给大容量Agent
      const xlTask: Partial<DevTask> = {
        id: 'task-xl',
        requiredCapabilities: ['typescript'],
        estimatedComplexity: 'XL',
      }

      const agent = pool.findAgentForTask(xlTask as DevTask)
      expect(agent?.id).toBe('dev-002')
    })
  })

  describe('状态管理', () => {
    it('分配任务后Agent状态应变为busy', () => {
      pool.register({ id: 'dev-001', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 2 })

      pool.assignTask('dev-001', 'task-1')

      expect(pool.get('dev-001')?.status).toBe('busy')
      expect(pool.get('dev-001')?.currentTasks).toContain('task-1')
    })

    it('释放任务后Agent状态应恢复idle', () => {
      pool.register({ id: 'dev-001', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 1 })

      pool.assignTask('dev-001', 'task-1')
      pool.releaseTask('dev-001', 'task-1')

      expect(pool.get('dev-001')?.status).toBe('idle')
      expect(pool.get('dev-001')?.currentTasks).toHaveLength(0)
    })

    it('多个任务时只有全部释放后才变为idle', () => {
      pool.register({ id: 'dev-001', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 2 })

      pool.assignTask('dev-001', 'task-1')
      pool.assignTask('dev-001', 'task-2')

      expect(pool.get('dev-001')?.status).toBe('busy')

      pool.releaseTask('dev-001', 'task-1')

      expect(pool.get('dev-001')?.status).toBe('busy')

      pool.releaseTask('dev-001', 'task-2')

      expect(pool.get('dev-001')?.status).toBe('idle')
    })

    it('应该能设置Agent离线', () => {
      pool.register({ id: 'dev-001', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 1 })

      pool.setOffline('dev-001')

      expect(pool.get('dev-001')?.status).toBe('offline')
    })

    it('不应该给离线Agent分配任务', () => {
      pool.register({ id: 'dev-001', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 1 })
      pool.setOffline('dev-001')

      const task: Partial<DevTask> = {
        id: 'task-1',
        requiredCapabilities: ['ts'],
        estimatedComplexity: 'M',
      }

      const agent = pool.findAgentForTask(task as DevTask)
      expect(agent).toBeUndefined()
    })
  })

  describe('统计与监控', () => {
    it('应该返回正确的统计信息', () => {
      pool.register({ id: 'dev-001', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 2 })
      pool.register({ id: 'dev-002', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 1 })
      pool.register({ id: 'rev-001', type: 'reviewer', capabilities: ['review'], maxConcurrentTasks: 3 })

      pool.assignTask('dev-001', 'task-1')
      pool.setOffline('rev-001')

      const stats = pool.getStats()

      expect(stats.total).toBe(3)
      expect(stats.idle).toBe(1) // dev-002
      expect(stats.busy).toBe(1) // dev-001
      expect(stats.offline).toBe(1) // rev-001
      expect(stats.totalCapacity).toBe(6) // 2+1+3
      expect(stats.usedCapacity).toBe(1) // dev-001有1个任务
    })

    it('应该触发状态变化回调', () => {
      const callback = vi.fn()
      pool.onStatusChange(callback)

      pool.register({ id: 'dev-001', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 1 })
      pool.assignTask('dev-001', 'task-1')

      expect(callback).toHaveBeenCalledWith('dev-001', 'busy')
    })
  })
})
