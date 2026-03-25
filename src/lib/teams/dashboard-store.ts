import type { DevTask, AgentState, TaskStatus } from './types'

interface TaskHistoryEntry {
  timestamp: Date
  status: TaskStatus
  agentId?: string
  message?: string
}

interface DashboardStats {
  tasks: {
    total: number
    pending: number
    running: number
    reviewing: number
    completed: number
    failed: number
  }
  agents: {
    total: number
    idle: number
    busy: number
    offline: number
  }
  progress: number
}

interface StoreEvent {
  type: string
  data: unknown
}

type StoreSubscriber = (event: StoreEvent) => void

export class DashboardStore {
  private tasks: Map<string, DevTask> = new Map()
  private agents: Map<string, AgentState> = new Map()
  private history: Map<string, TaskHistoryEntry[]> = new Map()
  private subscribers: StoreSubscriber[] = []

  // 任务管理
  addTask(task: DevTask): void {
    this.tasks.set(task.id, task)
    this.history.set(task.id, [{
      timestamp: new Date(),
      status: task.status,
      message: 'Task created',
    }])

    this.emit({
      type: 'task_added',
      data: task,
    })
  }

  getTask(taskId: string): DevTask | undefined {
    return this.tasks.get(taskId)
  }

  getAllTasks(): DevTask[] {
    return Array.from(this.tasks.values())
  }

  getTasksByStatus(status: TaskStatus): DevTask[] {
    return this.getAllTasks().filter(t => t.status === status)
  }

  updateTaskStatus(taskId: string, status: TaskStatus, message?: string): void {
    const task = this.tasks.get(taskId)
    if (!task) return

    task.status = status

    // 记录历史
    const taskHistory = this.history.get(taskId) || []
    taskHistory.push({
      timestamp: new Date(),
      status,
      agentId: task.assignedAgent,
      message,
    })
    this.history.set(taskId, taskHistory)

    this.emit({
      type: 'task_updated',
      data: { taskId, status, message },
    })
  }

  // Agent管理
  addAgent(agent: AgentState): void {
    this.agents.set(agent.id, agent)

    this.emit({
      type: 'agent_added',
      data: agent,
    })
  }

  getAgent(agentId: string): AgentState | undefined {
    return this.agents.get(agentId)
  }

  getAllAgents(): AgentState[] {
    return Array.from(this.agents.values())
  }

  updateAgentStatus(agentId: string, status: AgentState['status'], currentTasks?: string[]): void {
    const agent = this.agents.get(agentId)
    if (!agent) return

    agent.status = status
    if (currentTasks !== undefined) {
      agent.currentTasks = currentTasks
    }

    this.emit({
      type: 'agent_updated',
      data: { agentId, status, currentTasks },
    })
  }

  // 历史记录
  getTaskHistory(taskId: string): TaskHistoryEntry[] {
    return this.history.get(taskId) || []
  }

  // 统计信息
  getDashboardStats(): DashboardStats {
    const allTasks = this.getAllTasks()
    const allAgents = this.getAllAgents()

    const completed = allTasks.filter(t => t.status === 'completed').length
    const total = allTasks.length

    return {
      tasks: {
        total,
        pending: allTasks.filter(t => t.status === 'pending').length,
        running: allTasks.filter(t => t.status === 'running').length,
        reviewing: allTasks.filter(t => t.status === 'reviewing').length,
        completed,
        failed: allTasks.filter(t => t.status === 'failed').length,
      },
      agents: {
        total: allAgents.length,
        idle: allAgents.filter(a => a.status === 'idle').length,
        busy: allAgents.filter(a => a.status === 'busy').length,
        offline: allAgents.filter(a => a.status === 'offline').length,
      },
      progress: total > 0 ? Math.round((completed / total) * 10000) / 100 : 0,
    }
  }

  // 订阅机制
  subscribe(callback: StoreSubscriber): () => void {
    this.subscribers.push(callback)

    return () => {
      const index = this.subscribers.indexOf(callback)
      if (index !== -1) {
        this.subscribers.splice(index, 1)
      }
    }
  }

  private emit(event: StoreEvent): void {
    for (const subscriber of this.subscribers) {
      try {
        subscriber(event)
      } catch (err) {
        console.error('Subscriber error:', err)
      }
    }
  }

  // SSE事件生成
  createSSEEvent(eventType: string, data: unknown): string {
    return `event: ${eventType}\ndata: ${JSON.stringify(data)}\n\n`
  }
}
