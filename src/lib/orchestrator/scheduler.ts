import type { TaskStatus } from './types'

export interface SchedulableTask {
  id: string
  status: TaskStatus
  dependsOn: string[]
  group?: string
  execute?: () => Promise<TaskResult>
}

export interface TaskResult {
  success: boolean
  error?: string
}

export interface ScheduleResult {
  success: boolean
  completedTasks: string[]
  failedTask?: string
  error?: string
}

interface GetReadyOptions {
  maxConcurrency?: number
}

export class TaskScheduler {
  private tasks: SchedulableTask[]

  constructor(tasks: SchedulableTask[]) {
    this.tasks = tasks
  }

  getReady(options?: GetReadyOptions): SchedulableTask[] {
    const completedIds = new Set(
      this.tasks.filter(t => t.status === 'completed').map(t => t.id)
    )
    const runningCount = this.tasks.filter(t => t.status === 'running').length

    const ready = this.tasks.filter(t => {
      if (t.status !== 'pending') return false
      return t.dependsOn.every(dep => completedIds.has(dep))
    })

    if (options?.maxConcurrency) {
      const available = options.maxConcurrency - runningCount
      return ready.slice(0, Math.max(0, available))
    }

    return ready
  }

  markStatus(taskId: string, status: TaskStatus): void {
    const task = this.tasks.find(t => t.id === taskId)
    if (task) task.status = status
  }

  isComplete(): boolean {
    return this.tasks.every(t => t.status === 'completed' || t.status === 'failed')
  }

  hasFailed(): boolean {
    return this.tasks.some(t => t.status === 'failed')
  }

  private progressCallback?: (taskId: string, status: TaskStatus) => void

  onProgress(callback: (taskId: string, status: TaskStatus) => void): void {
    this.progressCallback = callback
  }

  private emitProgress(taskId: string, status: TaskStatus): void {
    if (this.progressCallback) {
      this.progressCallback(taskId, status)
    }
  }

  getTaskStatus(taskId: string): TaskStatus | undefined {
    return this.tasks.find(t => t.id === taskId)?.status
  }

  async run(options?: { maxConcurrency?: number }): Promise<ScheduleResult> {
    const completedTasks: string[] = []
    const maxConcurrency = options?.maxConcurrency ?? 4

    while (!this.isComplete()) {
      // Check for failures
      if (this.hasFailed()) {
        const failed = this.tasks.find(t => t.status === 'failed')
        return {
          success: false,
          completedTasks,
          failedTask: failed?.id,
          error: failed ? `Task ${failed.id} failed` : 'Unknown failure',
        }
      }

      // Get ready tasks
      const ready = this.getReady({ maxConcurrency })

      if (ready.length === 0) {
        // No ready tasks but not complete - check for deadlocks
        const pending = this.tasks.filter(t => t.status === 'pending')
        if (pending.length > 0) {
          // Check for missing dependencies
          for (const task of pending) {
            const missingDeps = task.dependsOn.filter(depId =>
              !this.tasks.some(t => t.id === depId)
            )
            if (missingDeps.length > 0) {
              return {
                success: false,
                completedTasks,
                error: `Missing dependency: ${missingDeps.join(', ')}`,
              }
            }
          }
        }
        // Wait a bit before checking again
        await new Promise(r => setTimeout(r, 100))
        continue
      }

      // Execute ready tasks in parallel
      const executing = ready.map(async (task) => {
        this.markStatus(task.id, 'running')
        this.emitProgress(task.id, 'running')

        try {
          if (task.execute) {
            const result = await task.execute()
            if (result.success) {
              this.markStatus(task.id, 'completed')
              this.emitProgress(task.id, 'completed')
              completedTasks.push(task.id)
            } else {
              this.markStatus(task.id, 'failed')
              this.emitProgress(task.id, 'failed')
            }
          } else {
            // No execute function - mark as completed (for compatibility)
            this.markStatus(task.id, 'completed')
            this.emitProgress(task.id, 'completed')
            completedTasks.push(task.id)
          }
        } catch (err) {
          this.markStatus(task.id, 'failed')
          this.emitProgress(task.id, 'failed')
        }
      })

      await Promise.all(executing)
    }

    // Final check for failures
    if (this.hasFailed()) {
      const failed = this.tasks.find(t => t.status === 'failed')
      return {
        success: false,
        completedTasks,
        failedTask: failed?.id,
        error: failed ? `Task ${failed.id} failed` : 'Unknown failure',
      }
    }

    return { success: true, completedTasks }
  }
}
