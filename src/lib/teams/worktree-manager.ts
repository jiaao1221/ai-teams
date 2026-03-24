import { execSync } from 'child_process'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'fs'
import { join } from 'path'

interface Worktree {
  agentId: string
  path: string
}

export interface MergeResult {
  success: boolean
  conflict: boolean
  errorMessage?: string
  conflictFiles?: string[]
}

export class WorktreeManager {
  private basePath: string
  private worktrees: Map<string, string> = new Map()

  constructor(basePath: string = '.claude/worktrees/teams') {
    this.basePath = basePath
    if (!existsSync(basePath)) {
      mkdirSync(basePath, { recursive: true })
    }
  }

  getBasePath(): string {
    return this.basePath
  }

  /**
   * 创建 git worktree
   */
  createWorktree(agentId: string): string {
    const worktreePath = join(this.basePath, agentId)

    // 确保目录不存在（如果存在，先清理）
    if (existsSync(worktreePath)) {
      try {
        execSync(`git worktree remove -f ${worktreePath}`, {
          cwd: process.cwd(),
          encoding: 'utf-8',
        })
      } catch {
        // 如果 git worktree remove 失败，直接删除目录
        rmSync(worktreePath, { recursive: true, force: true })
      }
    }

    // 创建 worktree
    execSync(`git worktree add -f ${worktreePath} HEAD`, {
      cwd: process.cwd(),
      encoding: 'utf-8',
    })

    this.worktrees.set(agentId, worktreePath)
    return worktreePath
  }

  /**
   * 移除 worktree
   */
  removeWorktree(agentId: string): void {
    const path = this.worktrees.get(agentId)
    if (!path) return

    try {
      execSync(`git worktree remove -f ${path}`, {
        cwd: process.cwd(),
        encoding: 'utf-8',
      })
    } catch {
      // 如果 git worktree remove 失败，强制删除目录
      if (existsSync(path)) {
        rmSync(path, { recursive: true, force: true })
      }
    }

    this.worktrees.delete(agentId)
  }

  /**
   * 获取 worktree 路径
   */
  getWorktree(agentId: string): string | undefined {
    return this.worktrees.get(agentId)
  }

  /**
   * 获取所有 worktree
   */
  getAllWorktrees(): Worktree[] {
    return Array.from(this.worktrees.entries()).map(([agentId, path]) => ({
      agentId,
      path,
    }))
  }

  /**
   * 将 worktree 的修改合并回主分支
   * 如果检测到冲突，返回失败结果，保留 worktree 供重新修改
   */
  mergeWorktree(agentId: string, taskId: string): MergeResult {
    const path = this.worktrees.get(agentId)
    if (!path) throw new Error(`Worktree for ${agentId} not found`)

    try {
      // 创建分支并提交
      execSync(`git checkout -b feature/${taskId}`, {
        cwd: path,
        encoding: 'utf-8',
      })

      execSync(`git add -A && git commit -m "feat(${taskId}): implementation"`, {
        cwd: path,
        encoding: 'utf-8',
        shell: 'bash',
      })

      // 获取分支的 commit hash
      const commitHash = execSync('git rev-parse HEAD', {
        cwd: path,
        encoding: 'utf-8',
      }).trim()

      // 尝试合并到主仓库
      try {
        execSync(`git merge ${commitHash} --no-ff -m "Merge ${taskId}"`, {
          cwd: process.cwd(),
          encoding: 'utf-8',
        })
        return { success: true, conflict: false }
      } catch (mergeError) {
        // 合并失败，检查是否是冲突
        const status = execSync('git status --porcelain', {
          cwd: process.cwd(),
          encoding: 'utf-8',
        })

        const conflictFiles = status
          .split('\n')
          .filter(line => line.startsWith('UU') || line.startsWith('AA') || line.startsWith('DD'))
          .map(line => line.slice(3).trim())

        // 中止合并
        try {
          execSync('git merge --abort', {
            cwd: process.cwd(),
            encoding: 'utf-8',
          })
        } catch {
          // 忽略 abort 失败
        }

        return {
          success: false,
          conflict: true,
          errorMessage: `代码合并冲突：与已合并的其他任务修改了同一文件的同一位置。冲突文件：${conflictFiles.join(', ')}`,
          conflictFiles,
        }
      }
    } catch (error) {
      return {
        success: false,
        conflict: false,
        errorMessage: `合并失败：${error}`,
      }
    }
  }

  /**
   * 检查是否存在潜在冲突（基于文件路径）
   * 用于在开发阶段提前发现可能的冲突
   */
  checkPotentialConflicts(agentId: string, otherAgentIds: string[]): string[] {
    const currentFiles = this.getChangedFiles(agentId).map(f => f.path)
    const conflictFiles: string[] = []

    for (const otherId of otherAgentIds) {
      const otherFiles = this.getChangedFiles(otherId).map(f => f.path)
      const common = currentFiles.filter(path => otherFiles.includes(path))
      conflictFiles.push(...common)
    }

    return [...new Set(conflictFiles)]
  }

  /**
   * 获取 worktree 中修改的文件
   */
  getChangedFiles(agentId: string): { path: string; content: string }[] {
    const path = this.worktrees.get(agentId)
    if (!path) return []

    // 获取修改的文件列表
    let output: string
    try {
      output = execSync('git diff --name-only HEAD', {
        cwd: path,
        encoding: 'utf-8',
      })
    } catch {
      return []
    }

    const files = output.trim().split('\n').filter(Boolean)

    return files.map((file) => {
      const fullPath = join(path, file)
      let content = ''
      try {
        content = readFileSync(fullPath, 'utf-8')
      } catch {
        // 文件可能不存在或无法读取
      }
      return { path: file, content }
    })
  }

  /**
   * 清理所有 worktree
   */
  cleanup(): void {
    for (const agentId of this.worktrees.keys()) {
      this.removeWorktree(agentId)
    }
    this.worktrees.clear()
  }
}
