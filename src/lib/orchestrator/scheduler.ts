import type { TaskStatus } from './types'

export interface SchedulableTask {
  id: string
  status: TaskStatus
  dependsOn: string[]
  group?: string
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
}
