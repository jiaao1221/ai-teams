import type {
  DevTask,
  AgentConfig,
  AgentState,
  TaskAssignment,
  ScheduleStats,
  CreateDevTaskOptions,
  TaskStatus,
  Attempt,
  ReviewResult,
} from './types'

export type { TaskStatus, Attempt, ReviewResult }

// 创建开发任务的工厂函数
export function createDevTask(options: CreateDevTaskOptions): DevTask {
  return {
    id: options.id,
    title: options.title,
    description: options.description ?? '',
    targetFiles: options.targetFiles,
    dependencies: options.dependencies ?? [],
    requiredCapabilities: options.requiredCapabilities ?? [],
    priority: options.priority ?? 5,
    estimatedComplexity: options.estimatedComplexity ?? 'M',
    maxRetries: options.maxRetries ?? 2,
    status: 'pending',
    currentAttempt: 0,
    attempts: [],
    createdAt: new Date(),
  }
}

export class TeamsScheduler {
  private tasks: Map<string, DevTask> = new Map()
  private agents: Map<string, AgentState> = new Map()

  // 任务管理
  addTask(task: DevTask): void {
    this.tasks.set(task.id, task)
  }

  getTask(taskId: string): DevTask | undefined {
    return this.tasks.get(taskId)
  }

  getPendingTasks(): DevTask[] {
    return Array.from(this.tasks.values()).filter(t => t.status === 'pending')
  }

  getReadyTasks(): DevTask[] {
    const completedIds = new Set(
      Array.from(this.tasks.values())
        .filter(t => t.status === 'completed')
        .map(t => t.id)
    )

    return Array.from(this.tasks.values())
      .filter(t => {
        if (t.status !== 'pending') return false
        return t.dependencies.every(dep => completedIds.has(dep))
      })
      .sort((a, b) => b.priority - a.priority) // 高优先级在前
  }

  // Agent管理
  registerAgent(config: AgentConfig): void {
    const state: AgentState = {
      ...config,
      status: 'idle',
      currentTasks: [],
    }
    this.agents.set(config.id, state)
  }

  getAvailableAgents(): AgentState[] {
    return Array.from(this.agents.values()).filter(a => a.status !== 'offline')
  }

  private findAgentForTask(task: DevTask): AgentState | undefined {
    return Array.from(this.agents.values()).find(agent => {
      // Agent必须在线且未满负荷
      if (agent.status === 'offline') return false
      if (agent.currentTasks.length >= agent.maxConcurrentTasks) return false

      // 检查能力匹配
      return task.requiredCapabilities.every(cap =>
        agent.capabilities.includes(cap)
      )
    })
  }

  // 任务分配
  assignTask(): TaskAssignment | null {
    const readyTasks = this.getReadyTasks()
    if (readyTasks.length === 0) return null

    for (const task of readyTasks) {
      const agent = this.findAgentForTask(task)
      if (agent) {
        // 更新任务状态
        task.status = 'running'
        task.assignedAgent = agent.id

        // 更新Agent状态
        agent.status = 'busy'
        agent.currentTasks.push(task.id)

        return { task, agent }
      }
    }

    return null
  }

  // 状态流转
  markRunning(taskId: string, agentId: string): void {
    const task = this.tasks.get(taskId)
    if (!task) return

    task.status = 'running'
    task.assignedAgent = agentId
    task.currentAttempt++

    const attempt: Attempt = {
      agentId,
      startedAt: new Date(),
      outcome: 'success', // 临时值，完成后更新
    }
    task.attempts.push(attempt)

    const agent = this.agents.get(agentId)
    if (agent) {
      agent.status = 'busy'
      if (!agent.currentTasks.includes(taskId)) {
        agent.currentTasks.push(taskId)
      }
    }
  }

  markReviewing(taskId: string): void {
    const task = this.tasks.get(taskId)
    if (!task) return

    task.status = 'reviewing'
  }

  markCompleted(taskId: string): void {
    const task = this.tasks.get(taskId)
    if (!task) return

    const previousAgentId = task.assignedAgent

    task.status = 'completed'
    task.completedAt = new Date()

    // 更新当前attempt
    const currentAttempt = task.attempts[task.attempts.length - 1]
    if (currentAttempt) {
      currentAttempt.completedAt = new Date()
      currentAttempt.outcome = 'success'
    }

    // 释放Agent
    if (previousAgentId) {
      this.releaseAgentTask(previousAgentId, taskId)
    }
  }

  markFailed(taskId: string, errorMessage?: string): void {
    const task = this.tasks.get(taskId)
    if (!task) return

    const previousAgentId = task.assignedAgent

    // 如果没有运行中的attempt（直接从pending失败），创建一个
    const currentAttempt = task.attempts[task.attempts.length - 1]
    if (currentAttempt && !currentAttempt.completedAt) {
      // 更新现有的未完成attempt
      currentAttempt.completedAt = new Date()
      currentAttempt.outcome = 'test_failed'
      currentAttempt.errorMessage = errorMessage
    } else {
      // 创建一个新的失败attempt记录（用于测试场景）
      task.currentAttempt++
      task.attempts.push({
        agentId: previousAgentId ?? 'unknown',
        startedAt: new Date(),
        completedAt: new Date(),
        outcome: 'test_failed',
        errorMessage,
      })
    }

    // 释放Agent
    if (previousAgentId) {
      this.releaseAgentTask(previousAgentId, taskId)
    }

    // 检查是否需要重试
    if (task.currentAttempt < task.maxRetries) {
      task.status = 'pending'
      task.assignedAgent = undefined
    } else {
      task.status = 'failed'
    }
  }

  private releaseAgentTask(agentId: string, taskId: string): void {
    const agent = this.agents.get(agentId)
    if (!agent) return

    agent.currentTasks = agent.currentTasks.filter(id => id !== taskId)

    // 如果没有其他任务，标记为idle
    if (agent.currentTasks.length === 0) {
      agent.status = 'idle'
    }
  }

  // 查询方法
  getTaskStatus(taskId: string): TaskStatus | undefined {
    return this.tasks.get(taskId)?.status
  }

  getTaskAgent(taskId: string): string | undefined {
    return this.tasks.get(taskId)?.assignedAgent
  }

  getTaskRetries(taskId: string): number {
    return this.tasks.get(taskId)?.currentAttempt ?? 0
  }

  // 统计
  getStats(): ScheduleStats {
    const allTasks = Array.from(this.tasks.values())
    const total = allTasks.length
    const pending = allTasks.filter(t => t.status === 'pending').length
    const running = allTasks.filter(t => t.status === 'running').length
    const reviewing = allTasks.filter(t => t.status === 'reviewing').length
    const completed = allTasks.filter(t => t.status === 'completed').length
    const failed = allTasks.filter(t => t.status === 'failed').length

    const progress = total > 0 ? Math.round((completed / total) * 10000) / 100 : 0

    return {
      total,
      pending,
      running,
      reviewing,
      completed,
      failed,
      progress,
    }
  }

  // 事件监听
  private progressCallback?: (taskId: string, status: TaskStatus) => void

  onProgress(callback: (taskId: string, status: TaskStatus) => void): void {
    this.progressCallback = callback
  }

  private emitProgress(taskId: string, status: TaskStatus): void {
    if (this.progressCallback) {
      this.progressCallback(taskId, status)
    }
  }
}
