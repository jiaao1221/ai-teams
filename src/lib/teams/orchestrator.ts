import { TeamsScheduler, createDevTask } from './scheduler'
import { AgentPool } from './agent-pool'
import { DashboardStore } from './dashboard-store'
import { ReviewerAgent } from './reviewer'
import { ClaudeDevAgent } from './claude-dev-agent'
import { WorktreeManager } from './worktree-manager'
import type {
  DevTask,
  AgentConfig,
  AgentState,
  ReviewResult,
  CreateDevTaskOptions,
} from './types'

interface ScheduleAssignment {
  taskId: string
  agentId: string
}

interface OrchestratorStatus {
  totalTasks: number
  pendingTasks: number
  runningTasks: number
  reviewingTasks: number
  completedTasks: number
  failedTasks: number
  agents: {
    total: number
    idle: number
    busy: number
    offline: number
  }
  progress: number
}

type OrchestratorEventType =
  | 'taskAdded'
  | 'taskStatusChanged'
  | 'taskAssigned'
  | 'reviewStarted'
  | 'reviewCompleted'
  | 'agentStatusChanged'
  | 'error'

type EventHandler = (data: Record<string, unknown>) => void

interface OrchestratorOptions {
  enableRealAgents?: boolean
  worktreeBasePath?: string
}

export class TeamsOrchestrator {
  private scheduler = new TeamsScheduler()
  private agentPool = new AgentPool()
  private store = new DashboardStore()
  private reviewer = new ReviewerAgent()
  private eventHandlers: Map<OrchestratorEventType, EventHandler[]> = new Map()
  private options: OrchestratorOptions
  private worktreeManager: WorktreeManager
  private claudeDevAgents: Map<string, ClaudeDevAgent> = new Map()

  constructor(options: OrchestratorOptions = {}) {
    this.options = {
      enableRealAgents: false,
      ...options,
    }
    this.worktreeManager = new WorktreeManager(options.worktreeBasePath)
  }

  // Agent管理
  registerAgent(config: AgentConfig): void {
    this.agentPool.register(config)
    this.store.addAgent({ ...config, status: 'idle', currentTasks: [] })
  }

  registerAgents(configs: AgentConfig[]): void {
    for (const config of configs) {
      this.registerAgent(config)
    }
  }

  getAgents(): AgentState[] {
    return this.agentPool.getAll()
  }

  getAgentsByType(type: AgentState['type']): AgentState[] {
    return this.agentPool.getByType(type)
  }

  // 任务管理
  addTask(options: Omit<CreateDevTaskOptions, 'id'> & { id?: string }): DevTask {
    const task = createDevTask({
      ...options,
      id: options.id ?? `task-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    })

    this.scheduler.addTask(task)
    this.store.addTask(task)

    this.emit('taskAdded', { task })

    return task
  }

  getTask(taskId: string): DevTask | undefined {
    return this.scheduler.getTask(taskId)
  }

  getPendingTasks(): DevTask[] {
    return this.scheduler.getPendingTasks()
  }

  // 任务调度
  async scheduleTasks(): Promise<ScheduleAssignment[]> {
    const assignments: ScheduleAssignment[] = []

    // 获取就绪任务
    const readyTasks = this.scheduler.getReadyTasks()

    for (const task of readyTasks) {
      // 查找合适的Agent
      const agent = this.agentPool.findAgentForTask(task)
      if (!agent) continue

      // 分配任务
      if (this.agentPool.assignTask(agent.id, task.id)) {
        this.scheduler.markRunning(task.id, agent.id)
        this.store.updateTaskStatus(task.id, 'running', `Assigned to ${agent.id}`)
        this.store.updateAgentStatus(agent.id, 'busy', [...agent.currentTasks, task.id])

        assignments.push({ taskId: task.id, agentId: agent.id })

        this.emit('taskAssigned', { taskId: task.id, agentId: agent.id })
        this.emit('taskStatusChanged', { taskId: task.id, status: 'running', agentId: agent.id })

        // 启动实际的开发工作（如果启用真实Agent模式）
        if (this.options.enableRealAgents) {
          this.executeTaskWithAgent(task, agent).catch(err => {
            console.error(`Task ${task.id} execution failed:`, err)
            this.failTask(task.id, String(err))
          })
        }
      }
    }

    return assignments
  }

  // 任务生命周期
  startTask(taskId: string, agentId: string): void {
    this.scheduler.markRunning(taskId, agentId)
    this.store.updateTaskStatus(taskId, 'running', 'Task started')
    this.emit('taskStatusChanged', { taskId, status: 'running', agentId })
  }

  startReview(taskId: string): void {
    this.scheduler.markReviewing(taskId)
    this.store.updateTaskStatus(taskId, 'reviewing', 'Review started')
    this.emit('reviewStarted', { taskId })
    this.emit('taskStatusChanged', { taskId, status: 'reviewing' })
  }

  /**
   * 提交审核结果（人工或自动）
   */
  submitReview(taskId: string, result: ReviewResult): boolean {
    const task = this.scheduler.getTask(taskId)
    if (!task) return false

    if (result.passed) {
      this.scheduler.markCompleted(taskId)
      this.store.updateTaskStatus(taskId, 'completed', 'Review passed')

      // 释放Agent
      if (task.assignedAgent) {
        this.agentPool.releaseTask(task.assignedAgent, taskId)
        const agent = this.agentPool.get(task.assignedAgent)
        if (agent) {
          this.store.updateAgentStatus(agent.id, agent.status, agent.currentTasks)
        }
      }

      this.emit('taskStatusChanged', { taskId, status: 'completed' })
      return true
    } else {
      // 审查失败，返回修改
      this.scheduler.markFailed(taskId, 'Review failed: ' + result.summary)
      this.store.updateTaskStatus(taskId, 'pending', 'Review rejected, needs rework')

      // 释放Agent
      if (task.assignedAgent) {
        this.agentPool.releaseTask(task.assignedAgent, taskId)
        const agent = this.agentPool.get(task.assignedAgent)
        if (agent) {
          this.store.updateAgentStatus(agent.id, agent.status, agent.currentTasks)
        }
      }

      this.emit('taskStatusChanged', { taskId, status: 'pending', reason: 'review_failed' })
      return false
    }
  }

  completeTask(taskId: string): void {
    this.scheduler.markCompleted(taskId)
    this.store.updateTaskStatus(taskId, 'completed', 'Task completed')

    const task = this.scheduler.getTask(taskId)
    if (task?.assignedAgent) {
      this.agentPool.releaseTask(task.assignedAgent, taskId)
      const agent = this.agentPool.get(task.assignedAgent)
      if (agent) {
        this.store.updateAgentStatus(agent.id, agent.status, agent.currentTasks)
      }
    }

    this.emit('taskStatusChanged', { taskId, status: 'completed' })
  }

  failTask(taskId: string, errorMessage: string): void {
    const task = this.scheduler.getTask(taskId)
    if (!task) return

    const previousAgent = task.assignedAgent

    this.scheduler.markFailed(taskId, errorMessage)

    // 释放Agent
    if (previousAgent) {
      this.agentPool.releaseTask(previousAgent, taskId)
      const agent = this.agentPool.get(previousAgent)
      if (agent) {
        this.store.updateAgentStatus(agent.id, agent.status, agent.currentTasks)
      }
    }

    // 检查是否可以重试
    const updatedTask = this.scheduler.getTask(taskId)
    if (updatedTask?.status === 'pending') {
      this.store.updateTaskStatus(taskId, 'pending', `Retry after failure: ${errorMessage}`)
      this.emit('taskStatusChanged', { taskId, status: 'pending', retry: true, errorMessage })
    } else {
      this.store.updateTaskStatus(taskId, 'failed', errorMessage)
      this.emit('taskStatusChanged', { taskId, status: 'failed', errorMessage })
    }
  }

  // 事件监听
  on(event: OrchestratorEventType, handler: EventHandler): () => void {
    const handlers = this.eventHandlers.get(event) || []
    handlers.push(handler)
    this.eventHandlers.set(event, handlers)

    return () => {
      const idx = handlers.indexOf(handler)
      if (idx !== -1) handlers.splice(idx, 1)
    }
  }

  private emit(event: OrchestratorEventType, data: Record<string, unknown>): void {
    const handlers = this.eventHandlers.get(event) || []
    for (const handler of handlers) {
      try {
        handler(data)
      } catch (err) {
        console.error(`Event handler error for ${event}:`, err)
      }
    }
  }

  // 统计
  getStatus(): OrchestratorStatus {
    const stats = this.scheduler.getStats()
    const agentStats = this.agentPool.getStats()

    return {
      totalTasks: stats.total,
      pendingTasks: stats.pending,
      runningTasks: stats.running,
      reviewingTasks: stats.reviewing,
      completedTasks: stats.completed,
      failedTasks: stats.failed,
      agents: {
        total: agentStats.total,
        idle: agentStats.idle,
        busy: agentStats.busy,
        offline: agentStats.offline,
      },
      progress: stats.progress,
    }
  }

  getDashboardStore(): DashboardStore {
    return this.store
  }

  // 批量操作
  async runAll(options?: { onProgress?: (stats: OrchestratorStatus) => void }): Promise<{
    success: boolean
    completed: string[]
    failed: string[]
  }> {
    const completed: string[] = []
    const failed: string[] = []

    // 持续调度直到没有就绪任务
    while (this.getPendingTasks().length > 0 || this.scheduler.getReadyTasks().length > 0) {
      const assignments = await this.scheduleTasks()

      if (assignments.length === 0) {
        // 没有可分配的任务，等待一会儿
        await new Promise(r => setTimeout(r, 100))
      }

      options?.onProgress?.(this.getStatus())
    }

    return {
      success: failed.length === 0,
      completed,
      failed,
    }
  }

  // 使用 Claude Code Agent + Worktree 执行任务（带强制审核闭环）
  private async executeTaskWithAgent(task: DevTask, agentState: AgentState): Promise<void> {
    // 1. 创建隔离的 worktree
    let worktreePath: string
    try {
      worktreePath = this.worktreeManager.createWorktree(agentState.id)
      console.log(`[${agentState.id}] Created worktree at ${worktreePath}`)
    } catch (err) {
      console.error(`[${agentState.id}] Failed to create worktree:`, err)
      this.failTask(task.id, `Failed to create worktree: ${err}`)
      return
    }

    // 2. 创建或获取 ClaudeDevAgent 实例
    let devAgent = this.claudeDevAgents.get(agentState.id)
    if (!devAgent) {
      devAgent = new ClaudeDevAgent(agentState, worktreePath)
      this.claudeDevAgents.set(agentState.id, devAgent)
    }

    // 3. 执行开发任务（可能带重试）
    const maxRetries = task.maxRetries
    let attemptNumber = task.currentAttempt + 1

    while (attemptNumber <= maxRetries) {
      try {
        console.log(`[${agentState.id}] Starting development for ${task.id}: ${task.title} (attempt ${attemptNumber}/${maxRetries})`)

        // 执行开发任务
        let devResult: { success: boolean; changedFiles: string[]; testPassed: boolean; buildPassed: boolean; summary: string; error?: string; worktreePath?: string }

        if (task.lastReviewResult && attemptNumber > 1) {
          // 重试：带上审核意见
          console.log(`[${agentState.id}] Retrying ${task.id} with review feedback`)
          devResult = await devAgent.executeRetryTask(
            task,
            task.lastReviewResult,
            attemptNumber,
            maxRetries
          )
        } else {
          // 首次执行
          devResult = await devAgent.executeTask(task)
        }

        if (!devResult.success) {
          // 开发失败，检查是否重试
          if (attemptNumber < maxRetries) {
            console.log(`[${agentState.id}] Development failed for ${task.id}, will retry (${attemptNumber}/${maxRetries})`)
            attemptNumber++
            continue
          }
          console.log(`[${agentState.id}] Development failed for ${task.id} after ${maxRetries} attempts`)
          this.failTask(task.id, devResult.error || 'Development failed')
          return
        }

        console.log(`[${agentState.id}] Development completed for ${task.id}`)

        // 4. 获取修改的文件进行审查
        const changedFiles = this.worktreeManager.getChangedFiles(agentState.id)

        if (changedFiles.length === 0) {
          // 没有文件修改
          if (attemptNumber < maxRetries) {
            console.log(`[${agentState.id}] No files modified for ${task.id}, will retry (${attemptNumber}/${maxRetries})`)
            attemptNumber++
            continue
          }
          this.failTask(task.id, 'No files were modified')
          return
        }

        // 5. 进入审查阶段（强制审核）
        this.startReview(task.id)

        // 6. 执行自动审查
        const reviewResult = await this.reviewTask(task.id, changedFiles, task)

        if (reviewResult.passed) {
          // 7. 审查通过，尝试合并代码
          console.log(`[${agentState.id}] Review passed, merging ${task.id}`)
          const mergeResult = this.worktreeManager.mergeWorktree(agentState.id, task.id)

          if (mergeResult.success) {
            this.completeTask(task.id)
            return
          } else if (mergeResult.conflict) {
            // 代码冲突，打回重新修改
            console.log(`[${agentState.id}] Merge conflict for ${task.id}, sending back for rework`)
            if (attemptNumber < maxRetries) {
              attemptNumber++
              continue
            }
            this.failTask(task.id, `代码冲突：${mergeResult.errorMessage}。请基于最新主分支重新修改。`)
            return
          } else {
            // 其他合并错误
            console.log(`[${agentState.id}] Merge failed for ${task.id}: ${mergeResult.errorMessage}`)
            if (attemptNumber < maxRetries) {
              attemptNumber++
              continue
            }
            this.failTask(task.id, `合并失败：${mergeResult.errorMessage}`)
            return
          }
        } else {
          // 8. 审查失败，保存审核结果并检查是否重试
          console.log(`[${agentState.id}] Review failed for ${task.id}: ${reviewResult.summary}`)

          // 保存审核结果到任务
          task.lastReviewResult = reviewResult
          task.currentAttempt = attemptNumber

          if (attemptNumber < maxRetries) {
            console.log(`[${agentState.id}] Will retry ${task.id} with review feedback (${attemptNumber}/${maxRetries})`)
            attemptNumber++
            continue
          } else {
            // 超过最大重试次数，标记为失败
            console.log(`[${agentState.id}] Max retries exceeded for ${task.id}, marking as failed`)
            this.failTaskWithReview(task.id, reviewResult)
            return
          }
        }
      } catch (err) {
        console.error(`[${agentState.id}] Task ${task.id} execution failed on attempt ${attemptNumber}:`, err)
        if (attemptNumber < maxRetries) {
          attemptNumber++
          continue
        }
        this.failTask(task.id, String(err))
        return
      }
    }

    // 可选：清理 worktree（或保留用于调试）
    // this.worktreeManager.removeWorktree(agentState.id)
  }

  /**
   * 执行审核任务（增强版，带任务信息）
   */
  async reviewTask(
    taskId: string,
    files: { path: string; content: string }[],
    task?: DevTask
  ): Promise<ReviewResult> {
    const input = task
      ? {
          taskId,
          taskTitle: task.title,
          taskDescription: task.description,
          files,
        }
      : {
          taskId,
          taskTitle: taskId,
          taskDescription: '',
          files,
        }

    const result = await this.reviewer.review(input)

    this.emit('reviewCompleted', { taskId, result })

    return result
  }

  /**
   * 标记任务失败（带审核结果）
   */
  failTaskWithReview(taskId: string, reviewResult: ReviewResult): void {
    const task = this.scheduler.getTask(taskId)
    if (!task) return

    const previousAgent = task.assignedAgent

    // 保存审核结果
    task.lastReviewResult = reviewResult

    // 记录失败尝试
    task.attempts.push({
      agentId: previousAgent || 'unknown',
      startedAt: new Date(),
      completedAt: new Date(),
      outcome: 'review_rejected',
      errorMessage: reviewResult.summary,
      reviewResult,
    })

    this.scheduler.markFailed(taskId, `Review failed after ${task.currentAttempt} attempts: ${reviewResult.summary}`)

    // 释放Agent
    if (previousAgent) {
      this.agentPool.releaseTask(previousAgent, taskId)
      const agent = this.agentPool.get(previousAgent)
      if (agent) {
        this.store.updateAgentStatus(agent.id, agent.status, agent.currentTasks)
      }
    }

    this.store.updateTaskStatus(taskId, 'failed', `审核未通过（已重试${task.currentAttempt}次）: ${reviewResult.summary}`)
    this.emit('taskStatusChanged', {
      taskId,
      status: 'failed',
      reason: 'max_retries_exceeded',
      reviewResult,
    })
  }

  // 获取 worktree 管理器（用于外部访问）
  getWorktreeManager(): WorktreeManager {
    return this.worktreeManager
  }

  // 清理所有资源
  cleanup(): void {
    this.worktreeManager.cleanup()
    this.claudeDevAgents.clear()
  }
}
