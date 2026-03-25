/**
 * Git Worktree Manager
 *
 * Real git worktree isolation for parallel agent development
 */

import { execAsync } from './exec-utils'
import { promises as fs } from 'fs'
import { join } from 'path'

export interface Worktree {
  id: string
  agentId: string
  path: string
  branch: string
  isClean: boolean
  currentTask?: string
  createdAt: Date
}

export interface WorktreeConfig {
  gitEmail?: string
  gitName?: string
}

export interface WorktreeStatus {
  hasUncommittedChanges: boolean
  currentBranch: string
  uncommittedFiles: string[]
  lastActivity: Date
}

export interface SyncResult {
  success: boolean
  hasConflicts?: boolean
  error?: string
}

interface WorktreeManagerOptions {
  maxWorktrees?: number
  basePath?: string
}

export class GitWorktreeManager {
  private worktrees: Map<string, Worktree> = new Map()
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
   * Create a new git worktree for an agent
   */
  async createWorktree(
    agentId: string,
    branch: string,
    baseRef: string,
    config?: WorktreeConfig
  ): Promise<Worktree> {
    // Check worktree limit
    if (this.worktrees.size >= this.options.maxWorktrees) {
      throw new Error(
        `Maximum worktrees (${this.options.maxWorktrees}) exceeded`
      )
    }

    // Verify base branch exists
    const branchExists = await this.checkBranchExists(baseRef)
    if (!branchExists) {
      throw new Error(`Invalid branch: ${baseRef} does not exist`)
    }

    // Check if branch already exists
    const branchAlreadyExists = await this.checkBranchExists(branch)
    if (branchAlreadyExists) {
      throw new Error(`Branch ${branch} already exists`)
    }

    const id = `wt-${agentId}-${Date.now()}`
    const worktreePath = `${this.options.basePath}/${id}`

    // Ensure base path exists
    await fs.mkdir(this.options.basePath, { recursive: true })

    // Create worktree using git worktree add
    await execAsync(
      `git worktree add -b "${branch}" "${worktreePath}" "${baseRef}"`,
      { cwd: this.baseRepo }
    )

    // Configure worktree
    if (config?.gitEmail) {
      await execAsync(`git config user.email "${config.gitEmail}"`, {
        cwd: worktreePath,
      })
    }
    if (config?.gitName) {
      await execAsync(`git config user.name "${config.gitName}"`, {
        cwd: worktreePath,
      })
    }

    const worktree: Worktree = {
      id,
      agentId,
      path: worktreePath,
      branch,
      isClean: true,
      createdAt: new Date(),
    }

    this.worktrees.set(id, worktree)
    return worktree
  }

  /**
   * List all active worktrees
   */
  async listWorktrees(): Promise<Worktree[]> {
    // Sync with actual git worktrees
    await this.syncWithGitWorktrees()
    return Array.from(this.worktrees.values())
  }

  /**
   * Get worktree status
   */
  async getWorktreeStatus(worktreeId: string): Promise<WorktreeStatus> {
    const worktree = this.worktrees.get(worktreeId)
    if (!worktree) {
      throw new Error(`Worktree ${worktreeId} not found`)
    }

    // Check for uncommitted changes
    const { stdout: statusOutput } = await execAsync(
      'git status --porcelain',
      { cwd: worktree.path }
    )

    const uncommittedFiles = statusOutput
      .split('\n')
      .filter((line) => line.trim().length > 0)
      .map((line) => line.slice(3).trim()) // Remove status prefix

    // Get current branch
    const { stdout: branchOutput } = await execAsync(
      'git rev-parse --abbrev-ref HEAD',
      { cwd: worktree.path }
    )

    return {
      hasUncommittedChanges: uncommittedFiles.length > 0,
      currentBranch: branchOutput.trim(),
      uncommittedFiles,
      lastActivity: new Date(),
    }
  }

  /**
   * Sync worktree from main branch (fetch + rebase)
   */
  async syncFromMain(worktreeId: string, baseBranch: string = 'main'): Promise<SyncResult> {
    const worktree = this.worktrees.get(worktreeId)
    if (!worktree) {
      throw new Error(`Worktree ${worktreeId} not found`)
    }

    try {
      // Try to fetch origin if it exists
      try {
        await execAsync('git fetch origin', { cwd: worktree.path })
      } catch {
        // Ignore fetch errors (remote may not be configured)
      }

      // Try to rebase onto base branch from main repo
      try {
        // Use main repo's base branch for rebase
        await execAsync(`git rebase "${baseBranch}"`, { cwd: worktree.path })
        return { success: true, hasConflicts: false }
      } catch (rebaseError) {
        // Check if there are conflicts
        const { stdout: conflictFiles } = await execAsync(
          'git diff --name-only --diff-filter=U',
          { cwd: worktree.path }
        )

        if (conflictFiles.trim().length > 0) {
          // Abort rebase to clean state
          await execAsync('git rebase --abort', { cwd: worktree.path })
          return {
            success: false,
            hasConflicts: true,
            error: 'Merge conflicts detected',
          }
        }

        throw rebaseError
      }
    } catch (error) {
      return {
        success: false,
        error: String(error),
      }
    }
  }

  /**
   * Remove a worktree
   */
  async removeWorktree(
    worktreeId: string,
    options: { force?: boolean } = {}
  ): Promise<void> {
    const worktree = this.worktrees.get(worktreeId)
    if (!worktree) {
      throw new Error(`Worktree ${worktreeId} not found`)
    }

    try {
      // Remove worktree using git worktree remove
      const forceFlag = options.force ? '--force' : ''
      await execAsync(`git worktree remove ${forceFlag} "${worktree.path}"`, {
        cwd: this.baseRepo,
      })
    } catch (error) {
      // If worktree path doesn't exist anymore, just clean up our record
      try {
        await fs.access(worktree.path)
        // Path exists, re-throw error
        throw error
      } catch {
        // Path doesn't exist, proceed with cleanup
      }
    }

    this.worktrees.delete(worktreeId)
  }

  /**
   * Prune obsolete worktrees (where directory was deleted externally)
   */
  async pruneObsolete(): Promise<Worktree[]> {
    const pruned: Worktree[] = []
    const obsoleteIds: string[] = []

    for (const [id, worktree] of this.worktrees.entries()) {
      try {
        await fs.access(worktree.path)
      } catch {
        // Directory doesn't exist, mark as obsolete
        obsoleteIds.push(id)
        pruned.push(worktree)
      }
    }

    for (const id of obsoleteIds) {
      this.worktrees.delete(id)
    }

    return pruned
  }

  /**
   * Sync internal state with actual git worktrees
   */
  private async syncWithGitWorktrees(): Promise<void> {
    try {
      const { stdout } = await execAsync('git worktree list --porcelain', {
        cwd: this.baseRepo,
      })

      const worktreePaths = new Set<string>()
      const lines = stdout.split('\n')
      let currentPath = ''

      for (const line of lines) {
        if (line.startsWith('worktree ')) {
          currentPath = line.slice(9)
          worktreePaths.add(currentPath)
        }
      }

      // Remove worktrees that no longer exist in git
      for (const [id, worktree] of this.worktrees.entries()) {
        if (!worktreePaths.has(worktree.path)) {
          this.worktrees.delete(id)
        }
      }
    } catch {
      // Ignore sync errors
    }
  }

  /**
   * Check if a branch exists
   */
  private async checkBranchExists(branch: string): Promise<boolean> {
    try {
      await execAsync(`git rev-parse --verify "${branch}"`, {
        cwd: this.baseRepo,
      })
      return true
    } catch {
      return false
    }
  }
}
