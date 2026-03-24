import type { AgentConfig, AgentState, DevTask } from './types'

interface PoolStats {
  total: number
  idle: number
  busy: number
  offline: number
  totalCapacity: number
  usedCapacity: number
}

export class AgentPool {
  private agents: Map<string, AgentState> = new Map()
  private statusChangeCallback?: (agentId: string, status: AgentState['status']) => void

  // Agent注册与管理
  register(config: AgentConfig): void {
    if (this.agents.has(config.id)) {
      throw new Error(`Agent ${config.id} already exists`)
    }

    const state: AgentState = {
      ...config,
      status: 'idle',
      currentTasks: [],
    }
    this.agents.set(config.id, state)
  }

  unregister(agentId: string): void {
    this.agents.delete(agentId)
  }

  get(agentId: string): AgentState | undefined {
    return this.agents.get(agentId)
  }

  // 获取agent的包装方法（兼容coordinator的调用方式）
  getAgent(agentId: string): { id: string; isBusy: boolean } | undefined {
    const agent = this.agents.get(agentId)
    if (!agent) return undefined
    return {
      id: agent.id,
      isBusy: agent.status === 'busy' || agent.currentTasks.length >= agent.maxConcurrentTasks,
    }
  }

  // 查找可用的agent（用于修复任务分配）
  findAvailableAgent(requiredCapabilities: string[]): { id: string } | undefined {
    const candidates = this.getAll()
      .filter((agent) => {
        // 排除离线Agent
        if (agent.status === 'offline') return false

        // 检查是否有空闲容量
        if (agent.currentTasks.length >= agent.maxConcurrentTasks) return false

        // 检查能力匹配
        return requiredCapabilities.every((cap) => agent.capabilities.includes(cap))
      })
      .sort((a, b) => {
        // 优先选择空闲的agent
        if (a.status === 'idle' && b.status !== 'idle') return -1
        if (a.status !== 'idle' && b.status === 'idle') return 1
        // 其次选择任务少的
        return a.currentTasks.length - b.currentTasks.length
      })

    return candidates[0] ? { id: candidates[0].id } : undefined
  }

  getAll(): AgentState[] {
    return Array.from(this.agents.values())
  }

  getByType(type: AgentState['type']): AgentState[] {
    return this.getAll().filter(a => a.type === type)
  }

  // 任务分配
  findAgentForTask(task: DevTask): AgentState | undefined {
    // XL复杂度任务优先分配给大容量Agent
    const isComplexTask = task.estimatedComplexity === 'XL' || task.estimatedComplexity === 'L'

    const candidates = this.getAll()
      .filter(agent => {
        // 排除离线Agent
        if (agent.status === 'offline') return false

        // 检查容量
        if (agent.currentTasks.length >= agent.maxConcurrentTasks) return false

        // 检查能力匹配
        return task.requiredCapabilities.every(cap => agent.capabilities.includes(cap))
      })
      .sort((a, b) => {
        // 复杂度高的任务优先分配给容量大的Agent
        if (isComplexTask) {
          return b.maxConcurrentTasks - a.maxConcurrentTasks
        }
        // 否则优先分配给空闲Agent
        return (a.currentTasks.length - b.currentTasks.length)
      })

    return candidates[0]
  }

  assignTask(agentId: string, taskId: string): boolean {
    const agent = this.agents.get(agentId)
    if (!agent) return false
    if (agent.status === 'offline') return false
    if (agent.currentTasks.length >= agent.maxConcurrentTasks) return false

    agent.currentTasks.push(taskId)

    // 只要有任务就标记为busy
    const newStatus: AgentState['status'] = 'busy'

    if (agent.status !== newStatus) {
      agent.status = newStatus
      this.emitStatusChange(agentId, newStatus)
    }

    return true
  }

  releaseTask(agentId: string, taskId: string): boolean {
    const agent = this.agents.get(agentId)
    if (!agent) return false

    const index = agent.currentTasks.indexOf(taskId)
    if (index === -1) return false

    agent.currentTasks.splice(index, 1)

    // 更新状态
    const newStatus: AgentState['status'] =
      agent.currentTasks.length === 0 ? 'idle' : 'busy'

    if (agent.status !== newStatus && agent.status !== 'offline') {
      agent.status = newStatus
      this.emitStatusChange(agentId, newStatus)
    }

    return true
  }

  setOffline(agentId: string): void {
    const agent = this.agents.get(agentId)
    if (!agent) return

    agent.status = 'offline'
    this.emitStatusChange(agentId, 'offline')
  }

  setOnline(agentId: string): void {
    const agent = this.agents.get(agentId)
    if (!agent) return

    const newStatus: AgentState['status'] =
      agent.currentTasks.length === 0 ? 'idle' : 'busy'

    agent.status = newStatus
    this.emitStatusChange(agentId, newStatus)
  }

  // 统计
  getStats(): PoolStats {
    const all = this.getAll()
    const idle = all.filter(a => a.status === 'idle').length
    const busy = all.filter(a => a.status === 'busy').length
    const offline = all.filter(a => a.status === 'offline').length
    const totalCapacity = all.reduce((sum, a) => sum + a.maxConcurrentTasks, 0)
    const usedCapacity = all.reduce((sum, a) => sum + a.currentTasks.length, 0)

    return {
      total: all.length,
      idle,
      busy,
      offline,
      totalCapacity,
      usedCapacity,
    }
  }

  // 事件监听
  onStatusChange(callback: (agentId: string, status: AgentState['status']) => void): void {
    this.statusChangeCallback = callback
  }

  private emitStatusChange(agentId: string, status: AgentState['status']): void {
    if (this.statusChangeCallback) {
      this.statusChangeCallback(agentId, status)
    }
  }
}
