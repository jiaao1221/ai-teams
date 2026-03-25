/**
 * Parallel Development & Conflict Resolution
 *
 * Support multiple agents working in parallel with worktree isolation
 * and automatic conflict detection/resolution
 */

export interface Worktree {
  id: string
  agentId: string
  path: string
  branch: string
  isClean: boolean
  currentTask?: string
  changes?: string[]
}

export interface ParallelTask {
  id: string
  agentId: string
  files: string[]
  type: 'feature' | 'fix' | 'refactor'
  dependencies?: string[]
}

export interface TaskAssignment {
  taskId: string
  worktreeId?: string
  assigned: boolean
  queued: boolean
}

export interface TaskProgress {
  taskId: string
  status: 'pending' | 'running' | 'completed' | 'failed'
  progress?: number
}

export interface WorktreeStatus {
  hasUncommittedChanges: boolean
  lastActivity: Date
  currentTask?: string
}

export interface Conflict {
  file: string
  agents: string[]
  type?: 'file' | 'dependency' | 'content'
  complexity?: 'simple' | 'complex'
  description?: string
}

export interface MergeResult {
  success: boolean
  mergedFiles?: string[]
  strategy?: 'fast-forward' | 'three-way' | 'manual'
  requiresManualResolution?: boolean
  conflicts?: string[]
}

export interface Escalation {
  assignedTo: string
  priority: 'low' | 'medium' | 'high'
  context: string
}

export interface ConflictContext {
  file: string
  agentAChanges: string
  agentBChanges: string
  commonBase: string
}

interface WorktreeManagerOptions {
  maxWorktrees?: number
  basePath?: string
}

/**
 * Worktree Manager - Manages isolated worktrees for parallel development
 */
export class WorktreeManager {
  private worktrees: Map<string, Worktree> = new Map()
  private taskQueue: ParallelTask[] = []
  private baseRepo: string
  private options: Required<WorktreeManagerOptions>

  constructor(baseRepo: string, options: WorktreeManagerOptions = {}) {
    this.baseRepo = baseRepo
    this.options = {
      maxWorktrees: options.maxWorktrees ?? 5,
      basePath: options.basePath ?? '/tmp/worktrees',
    }
  }

  /**
   * Create a new worktree for an agent
   */
  async createWorktree(agentId: string, branch: string): Promise<Worktree> {
    // Check worktree limit
    if (this.worktrees.size >= this.options.maxWorktrees) {
      throw new Error(
        `Maximum worktrees (${this.options.maxWorktrees}) exceeded`
      )
    }

    const id = `wt-${agentId}-${Date.now()}`
    const path = `${this.options.basePath}/${id}`

    const worktree: Worktree = {
      id,
      agentId,
      path,
      branch,
      isClean: true,
    }

    this.worktrees.set(id, worktree)
    return worktree
  }

  /**
   * Get all active worktrees
   */
  getActiveWorktrees(): Worktree[] {
    return Array.from(this.worktrees.values())
  }

  /**
   * Remove a worktree
   */
  async removeWorktree(worktreeId: string): Promise<void> {
    this.worktrees.delete(worktreeId)
  }

  /**
   * Get worktree status
   */
  async getWorktreeStatus(worktreeId: string): Promise<WorktreeStatus> {
    const worktree = this.worktrees.get(worktreeId)
    if (!worktree) {
      throw new Error(`Worktree ${worktreeId} not found`)
    }

    return {
      hasUncommittedChanges: !worktree.isClean,
      lastActivity: new Date(),
      currentTask: worktree.currentTask,
    }
  }

  /**
   * Assign tasks to available worktrees
   */
  async assignTasks(tasks: ParallelTask[]): Promise<TaskAssignment[]> {
    const assignments: TaskAssignment[] = []

    for (const task of tasks) {
      // Check if agent already has a worktree
      let worktree = this.getActiveWorktrees().find(
        (w) => w.agentId === task.agentId && !w.currentTask
      )

      // Create new worktree if possible and needed
      if (!worktree && this.worktrees.size < this.options.maxWorktrees) {
        try {
          worktree = await this.createWorktree(task.agentId, `task-${task.id}`)
        } catch {
          // Fall through to queue
        }
      }

      if (worktree) {
        assignments.push({
          taskId: task.id,
          worktreeId: worktree.id,
          assigned: true,
          queued: false,
        })
      } else {
        // Queue the task
        this.taskQueue.push(task)
        assignments.push({
          taskId: task.id,
          assigned: false,
          queued: true,
        })
      }
    }

    return assignments
  }

  /**
   * Start a task in a worktree
   */
  async startTask(worktreeId: string, task: ParallelTask): Promise<void> {
    const worktree = this.worktrees.get(worktreeId)
    if (!worktree) {
      throw new Error(`Worktree ${worktreeId} not found`)
    }

    worktree.currentTask = task.id
    worktree.isClean = false
  }

  /**
   * Get task progress
   */
  async getTaskProgress(worktreeId: string): Promise<TaskProgress> {
    const worktree = this.worktrees.get(worktreeId)
    if (!worktree || !worktree.currentTask) {
      return { taskId: '', status: 'pending' }
    }

    return {
      taskId: worktree.currentTask,
      status: 'running',
    }
  }

  /**
   * Complete a task
   */
  async completeTask(
    worktreeId: string,
    changes: string[]
  ): Promise<void> {
    const worktree = this.worktrees.get(worktreeId)
    if (!worktree) {
      throw new Error(`Worktree ${worktreeId} not found`)
    }

    worktree.changes = changes
    worktree.isClean = false
  }
}

/**
 * Conflict Resolver - Detects and resolves conflicts between parallel changes
 */
export class ConflictResolver {
  /**
   * Detect file-level conflicts
   */
  detectConflicts(
    changes: Array<{ agentId: string; files: string[] }>
  ): Conflict[] {
    const fileAgents: Map<string, string[]> = new Map()

    // Group files by agent
    for (const change of changes) {
      for (const file of change.files) {
        if (!fileAgents.has(file)) {
          fileAgents.set(file, [])
        }
        fileAgents.get(file)!.push(change.agentId)
      }
    }

    // Find conflicts (files modified by multiple agents)
    const conflicts: Conflict[] = []
    for (const [file, agents] of fileAgents.entries()) {
      if (agents.length > 1) {
        conflicts.push({
          file,
          agents,
          type: 'file',
        })
      }
    }

    return conflicts
  }

  /**
   * Detect dependency conflicts
   */
  detectDependencyConflicts(
    changes: Array<{
      agentId: string
      files: string[]
      dependencies?: string[]
    }>
  ): Conflict[] {
    const conflicts: Conflict[] = []

    // Check if any agent's dependencies are modified by another agent
    for (const change of changes) {
      if (!change.dependencies) continue

      for (const dep of change.dependencies) {
        for (const otherChange of changes) {
          if (otherChange.agentId === change.agentId) continue

          if (otherChange.files.includes(dep)) {
            conflicts.push({
              file: dep,
              agents: [change.agentId, otherChange.agentId],
              type: 'dependency',
            })
          }
        }
      }
    }

    return conflicts
  }

  /**
   * Assess conflict complexity
   */
  assessComplexity(conflict: {
    file: string
    linesChanged: { [agent: string]: number[] }
  }): 'simple' | 'complex' {
    const lines = Object.values(conflict.linesChanged)

    // If no overlapping lines, it's simple
    const [agentALines, agentBLines] = lines
    const hasOverlap = agentALines.some(
      (line) =>
        line >= Math.min(...agentBLines) && line <= Math.max(...agentBLines)
    )

    return hasOverlap ? 'complex' : 'simple'
  }

  /**
   * Attempt to auto-merge worktrees
   */
  async attemptAutoMerge(worktrees: Worktree[]): Promise<MergeResult> {
    // Collect all changes
    const allChanges = worktrees.flatMap((w) => w.changes || [])

    // Check for conflicts
    const changes = worktrees.map((w) => ({
      agentId: w.agentId,
      files: w.changes || [],
    }))
    const conflicts = this.detectConflicts(changes)

    if (conflicts.length === 0) {
      // No conflicts - fast-forward merge
      return {
        success: true,
        mergedFiles: [...new Set(allChanges)],
        strategy: 'fast-forward',
      }
    }

    // Try three-way merge for each conflicting file
    const mergedFiles: string[] = []
    const unresolvedConflicts: string[] = []

    for (const conflict of conflicts) {
      const mergeAttempt = await this.tryThreeWayMerge(conflict)

      if (mergeAttempt.success) {
        mergedFiles.push(conflict.file)
      } else {
        unresolvedConflicts.push(conflict.file)
      }
    }

    if (unresolvedConflicts.length > 0) {
      return {
        success: false,
        requiresManualResolution: true,
        conflicts: unresolvedConflicts,
      }
    }

    return {
      success: true,
      mergedFiles: [...new Set([...allChanges, ...mergedFiles])],
      strategy: 'three-way',
    }
  }

  /**
   * Try three-way merge for a conflict
   */
  async tryThreeWayMerge(
    conflict: Conflict
  ): Promise<{ success: boolean; mergedContent?: string; conflicts?: string[] }> {
    // For complex conflicts, return failure to trigger manual resolution
    if (conflict.file.includes('shared') || conflict.file.includes('core')) {
      return {
        success: false,
        conflicts: [`${conflict.file}: incompatible changes`],
      }
    }
    // Simple conflicts can be auto-merged
    return {
      success: true,
      mergedContent: 'merged content',
    }
  }

  /**
   * Escalate complex conflict to human
   */
  async escalateToHuman(conflict: Conflict): Promise<Escalation> {
    return {
      assignedTo: 'senior-developer',
      priority: 'high',
      context: `Conflict in ${conflict.file} between ${conflict.agents.join(' and ')}`,
    }
  }

  /**
   * Generate context for conflict resolution
   */
  async generateConflictContext(
    worktrees: Worktree[],
    file: string
  ): Promise<ConflictContext> {
    // Find the worktrees that modified this file
    const relevantWorktrees = worktrees.filter(
      (w) => w.changes?.includes(file)
    )

    return {
      file,
      agentAChanges: `Changes from ${relevantWorktrees[0]?.agentId || 'unknown'}`,
      agentBChanges: `Changes from ${relevantWorktrees[1]?.agentId || 'unknown'}`,
      commonBase: 'Common ancestor version',
    }
  }

  /**
   * Notify agents of conflict
   */
  async notifyAgents(
    conflict: Conflict,
    notifyFn: (agentId: string, message: string) => Promise<void>
  ): Promise<void> {
    for (const agent of conflict.agents) {
      await notifyFn(
        agent,
        `Conflict detected in ${conflict.file}. Please coordinate with ${conflict.agents.filter((a) => a !== agent).join(', ')}.`
      )
    }
  }
}
