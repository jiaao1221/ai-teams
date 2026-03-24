import { resolve, relative, isAbsolute, normalize } from 'path'

interface ToolResult {
  success: boolean
  result?: unknown
  error?: string
}

/**
 * Worktree 工具包装器
 * 强制所有文件操作限制在指定工作区内
 */
export class WorktreeToolWrapper {
  private worktreePath: string
  private allowedTools: Set<string>

  constructor(worktreePath: string) {
    this.worktreePath = resolve(worktreePath)
    this.allowedTools = new Set(['Read', 'Edit', 'Write', 'Bash', 'Glob', 'Grep'])
  }

  /**
   * 验证并规范化路径，确保在工作区内
   */
  private validatePath(inputPath: string): { valid: boolean; resolvedPath?: string; error?: string } {
    // 规范化路径
    let resolved: string
    if (isAbsolute(inputPath)) {
      resolved = normalize(inputPath)
    } else {
      resolved = resolve(this.worktreePath, inputPath)
    }

    // 检查路径是否在工作区内（使用 resolve 后比较）
    const relativePath = relative(this.worktreePath, resolved)

    // 检查是否试图跳出工作区
    if (relativePath.startsWith('..') || relativePath === '..') {
      return {
        valid: false,
        error: `路径越界: ${inputPath} 解析为 ${resolved}，超出工作区 ${this.worktreePath}`,
      }
    }

    return { valid: true, resolvedPath: resolved }
  }

  /**
   * 验证多个路径
   */
  private validatePaths(paths: string[]): { valid: boolean; resolvedPaths?: string[]; error?: string } {
    const resolvedPaths: string[] = []

    for (const p of paths) {
      const result = this.validatePath(p)
      if (!result.valid) {
        return { valid: false, error: result.error }
      }
      resolvedPaths.push(result.resolvedPath!)
    }

    return { valid: true, resolvedPaths }
  }

  /**
   * 包装 Read 工具
   */
  wrapRead(originalRead: (path: string) => Promise<string>): (path: string) => Promise<ToolResult> {
    return async (path: string): Promise<ToolResult> => {
      const validation = this.validatePath(path)
      if (!validation.valid) {
        return { success: false, error: validation.error }
      }

      try {
        const content = await originalRead(validation.resolvedPath!)
        return { success: true, result: content }
      } catch (err) {
        return { success: false, error: `读取失败: ${err}` }
      }
    }
  }

  /**
   * 包装 Write 工具
   */
  wrapWrite(
    originalWrite: (path: string, content: string) => Promise<void>,
  ): (path: string, content: string) => Promise<ToolResult> {
    return async (path: string, content: string): Promise<ToolResult> => {
      const validation = this.validatePath(path)
      if (!validation.valid) {
        return { success: false, error: validation.error }
      }

      try {
        await originalWrite(validation.resolvedPath!, content)
        return { success: true }
      } catch (err) {
        return { success: false, error: `写入失败: ${err}` }
      }
    }
  }

  /**
   * 包装 Edit 工具
   */
  wrapEdit(
    originalEdit: (path: string, oldString: string, newString: string) => Promise<void>,
  ): (path: string, oldString: string, newString: string) => Promise<ToolResult> {
    return async (path: string, oldString: string, newString: string): Promise<ToolResult> => {
      const validation = this.validatePath(path)
      if (!validation.valid) {
        return { success: false, error: validation.error }
      }

      try {
        await originalEdit(validation.resolvedPath!, oldString, newString)
        return { success: true }
      } catch (err) {
        return { success: false, error: `编辑失败: ${err}` }
      }
    }
  }

  /**
   * 包装 Bash 工具 - 自动添加 cd 前缀
   */
  wrapBash(
    originalBash: (command: string, options?: { cwd?: string }) => Promise<{ stdout: string; stderr: string }>,
  ): (command: string, options?: { cwd?: string }) => Promise<ToolResult> {
    return async (command: string, _options?: { cwd?: string }): Promise<ToolResult> => {
      // 检查命令是否包含危险操作
      const dangerousPatterns = [
        /cd\s+\//, // cd / 根目录
        /cd\s+~/,  // cd ~ home目录
        /cd\s+\.\./, // cd .. 上级目录
        /rm\s+-rf\s+\//, // rm -rf /
      ]

      for (const pattern of dangerousPatterns) {
        if (pattern.test(command)) {
          return {
            success: false,
            error: `命令包含危险操作模式: ${pattern}`,
          }
        }
      }

      // 如果命令尝试切换目录，拦截并限制在工作区内
      const cdPattern = /^cd\s+(.+)$/
      const cdMatch = command.match(cdPattern)
      if (cdMatch) {
        const targetDir = cdMatch[1].trim()
        const validation = this.validatePath(targetDir)
        if (!validation.valid) {
          return { success: false, error: validation.error }
        }
        // 将 cd 命令替换为 echo，因为我们会通过 cwd 控制
        return { success: true, result: { stdout: '目录切换已处理', stderr: '' } }
      }

      // 自动添加 cd 前缀，强制在工作区执行
      const wrappedCommand = `cd "${this.worktreePath}" && ${command}`

      try {
        const result = await originalBash(wrappedCommand, { cwd: this.worktreePath })
        return { success: true, result }
      } catch (err) {
        return { success: false, error: `命令执行失败: ${err}` }
      }
    }
  }

  /**
   * 包装 Glob 工具
   */
  wrapGlob(
    originalGlob: (pattern: string, options?: { path?: string }) => Promise<string[]>,
  ): (pattern: string, options?: { path?: string }) => Promise<ToolResult> {
    return async (pattern: string, options?: { path?: string }): Promise<ToolResult> => {
      // 限制搜索路径在工作区内
      const searchPath = options?.path ? resolve(this.worktreePath, options.path) : this.worktreePath

      const validation = this.validatePath(searchPath)
      if (!validation.valid) {
        return { success: false, error: validation.error }
      }

      try {
        const files = await originalGlob(pattern, { path: validation.resolvedPath })
        return { success: true, result: files }
      } catch (err) {
        return { success: false, error: `Glob 搜索失败: ${err}` }
      }
    }
  }

  /**
   * 包装 Grep 工具
   */
  wrapGrep(
    originalGrep: (pattern: string, options?: { path?: string; glob?: string }) => Promise<Array<{ file: string; line: number; content: string }>>,
  ): (pattern: string, options?: { path?: string; glob?: string }) => Promise<ToolResult> {
    return async (pattern: string, options?: { path?: string; glob?: string }): Promise<ToolResult> => {
      // 限制搜索路径在工作区内
      const searchPath = options?.path ? resolve(this.worktreePath, options.path) : this.worktreePath

      const validation = this.validatePath(searchPath)
      if (!validation.valid) {
        return { success: false, error: validation.error }
      }

      try {
        const matches = await originalGrep(pattern, { ...options, path: validation.resolvedPath })
        return { success: true, result: matches }
      } catch (err) {
        return { success: false, error: `Grep 搜索失败: ${err}` }
      }
    }
  }

  /**
   * 获取工作区路径
   */
  getWorktreePath(): string {
    return this.worktreePath
  }
}

/**
 * 创建工具集（带路径限制）
 */
export function createRestrictedTools(worktreePath: string) {
  const wrapper = new WorktreeToolWrapper(worktreePath)

  return {
    wrapper,
    validatePath: (path: string) => wrapper['validatePath'](path),
  }
}
