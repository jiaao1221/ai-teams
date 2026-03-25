/**
 * Git Command Runner
 *
 * Wrapper for local git operations with proper error handling
 */

import { execAsync } from './exec-utils'

export interface RebaseResult {
  success: boolean
  hasConflicts?: boolean
  error?: string
}

export interface CommitOptions {
  author?: string
}

export interface UncommittedChanges {
  staged: string[]
  unstaged: string[]
  untracked: string[]
}

export class GitCommandRunner {
  constructor(private cwd: string) {}

  /**
   * Add files to staging area
   */
  async add(files: string[]): Promise<void> {
    const fileList = files.join(' ')
    await execAsync(`git add ${fileList}`, { cwd: this.cwd })
  }

  /**
   * Commit staged changes
   * @returns The commit SHA
   */
  async commit(message: string, options?: CommitOptions): Promise<string> {
    let cmd = `git commit -m "${message}"`

    if (options?.author) {
      cmd += ` --author="${options.author}"`
    }

    await execAsync(cmd, { cwd: this.cwd })

    // Return the commit SHA
    return this.getLastCommitSha()
  }

  /**
   * Get the current branch name
   */
  async getCurrentBranch(): Promise<string> {
    const { stdout } = await execAsync('git rev-parse --abbrev-ref HEAD', {
      cwd: this.cwd,
    })
    return stdout.trim()
  }

  /**
   * Get the last commit SHA
   */
  async getLastCommitSha(): Promise<string> {
    const { stdout } = await execAsync('git rev-parse HEAD', {
      cwd: this.cwd,
    })
    return stdout.trim()
  }

  /**
   * Fetch from remote
   */
  async fetch(remote: string = 'origin'): Promise<void> {
    await execAsync(`git fetch ${remote} --prune`, { cwd: this.cwd })
  }

  /**
   * Push to remote
   */
  async push(remote: string = 'origin', branch: string): Promise<void> {
    await execAsync(`git push ${remote} ${branch}`, { cwd: this.cwd })
  }

  /**
   * Rebase onto target branch
   */
  async rebase(target: string): Promise<RebaseResult> {
    try {
      await execAsync(`git rebase ${target}`, { cwd: this.cwd })
      return { success: true, hasConflicts: false }
    } catch (error) {
      // Check if there are conflicts
      const hasConflicts = await this.hasConflicts()
      if (hasConflicts) {
        // Abort the rebase to return to clean state
        await execAsync('git rebase --abort', { cwd: this.cwd })
        return {
          success: false,
          hasConflicts: true,
          error: 'Merge conflicts detected during rebase',
        }
      }
      return {
        success: false,
        hasConflicts: false,
        error: String(error),
      }
    }
  }

  /**
   * Check if there are merge conflicts
   */
  async hasConflicts(): Promise<boolean> {
    try {
      const { stdout } = await execAsync(
        'git diff --name-only --diff-filter=U',
        { cwd: this.cwd }
      )
      return stdout.trim().length > 0
    } catch {
      return false
    }
  }

  /**
   * Get uncommitted changes
   */
  async getUncommittedChanges(): Promise<UncommittedChanges> {
    const { stdout } = await execAsync('git status --porcelain', {
      cwd: this.cwd,
    })

    const lines = stdout.split('\n').filter((line) => line.trim().length > 0)

    const staged: string[] = []
    const unstaged: string[] = []
    const untracked: string[] = []

    for (const line of lines) {
      const indexStatus = line[0]
      const workTreeStatus = line[1]
      const filePath = line.slice(3).trim()

      // Parse git status porcelain format
      // XY where X is index status, Y is working tree status
      // ?? = untracked
      // M = modified, A = added, D = deleted, R = renamed, C = copied, U = updated but unmerged

      if (indexStatus === '?' && workTreeStatus === '?') {
        untracked.push(filePath)
      } else {
        if (indexStatus !== ' ') {
          staged.push(filePath)
        }
        if (workTreeStatus !== ' ') {
          unstaged.push(filePath)
        }
      }
    }

    return { staged, unstaged, untracked }
  }

  /**
   * Create a new branch
   */
  async createBranch(branchName: string): Promise<void> {
    await execAsync(`git branch ${branchName}`, { cwd: this.cwd })
  }

  /**
   * Checkout a branch
   */
  async checkout(...args: string[]): Promise<void> {
    await execAsync(`git checkout ${args.join(' ')}`, { cwd: this.cwd })
  }

  /**
   * List all branches
   */
  async listBranches(): Promise<string[]> {
    const { stdout } = await execAsync('git branch --format="%(refname:short)"', {
      cwd: this.cwd,
    })
    return stdout.split('\n').filter((b) => b.trim().length > 0)
  }
}
