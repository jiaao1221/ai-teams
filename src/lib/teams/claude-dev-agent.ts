import { DevAgent } from './dev-agent'
import { query } from '@anthropic-ai/claude-agent-sdk'
import type { DevTask, AgentConfig, ReviewResult } from './types'
import type { PreToolUseHookSpecificOutput } from '@anthropic-ai/claude-agent-sdk'
import { resolve, relative, isAbsolute, normalize } from 'path'

interface DevResult {
  success: boolean
  changedFiles: string[]
  testPassed: boolean
  buildPassed: boolean
  summary: string
  error?: string
  worktreePath?: string
}

/**
 * 重试任务上下文
 */
interface RetryContext {
  attemptNumber: number
  maxRetries: number
  previousReview: ReviewResult
}

/**
 * 带路径限制的 Claude Dev Agent
 * 所有文件操作强制限制在指定 worktree 内
 */
export class ClaudeDevAgent extends DevAgent {
  private worktreePath: string

  constructor(config: AgentConfig, worktreePath: string) {
    super(config)
    this.worktreePath = resolve(worktreePath)
  }

  getWorktreePath(): string {
    return this.worktreePath
  }

  /**
   * 验证路径是否在工作区内
   */
  private validatePath(inputPath: string): { valid: boolean; resolvedPath?: string; error?: string } {
    if (!inputPath) {
      return { valid: false, error: '路径不能为空' }
    }

    // 规范化路径
    let resolved: string
    if (isAbsolute(inputPath)) {
      resolved = normalize(inputPath)
    } else {
      resolved = resolve(this.worktreePath, inputPath)
    }

    // 检查路径是否在工作区内
    const relativePath = relative(this.worktreePath, resolved)

    // 检查是否试图跳出工作区
    if (relativePath.startsWith('..') || relativePath === '..') {
      return {
        valid: false,
        error: `路径越界: "${inputPath}" 超出工作区 "${this.worktreePath}"`,
      }
    }

    return { valid: true, resolvedPath: resolved }
  }

  /**
   * 生成给 Claude Agent SDK 的提示词
   * @param task - 开发任务
   * @param retryContext - 重试上下文（如果是重试）
   */
  generatePrompt(task: DevTask, retryContext?: RetryContext): string {
    const isRetry = retryContext !== undefined
    const attemptInfo = isRetry
      ? `\n## 重试信息\n- **当前尝试**: ${retryContext!.attemptNumber} / ${retryContext!.maxRetries}\n- **本次为重新修改**: 之前的代码未通过审核，请根据审核意见修改`
      : ''

    const reviewSection = isRetry
      ? this.formatReviewFeedback(retryContext!.previousReview)
      : ''

    return `你是一个专业的软件工程师，使用 TDD（测试驱动开发）完成任务。

## 任务信息
- **ID**: ${task.id}
- **标题**: ${task.title}
- **描述**: ${task.description}
- **目标文件**: ${task.targetFiles.join(', ')}
- **复杂度**: ${task.estimatedComplexity}${attemptInfo}

## 重要约束
1. **工作目录**: ${this.worktreePath}
2. 你必须在此目录下工作，不要切换目录
3. 严格遵循 TDD 流程：红 -> 绿 -> 重构
4. 所有代码必须通过 ESLint 和 TypeScript 检查
5. 测试覆盖率 > 80%
${reviewSection}
## 开发流程

### 第1步：编写失败的测试
1. 分析需求，确定需要测试的功能点
2. 在对应的测试文件中编写测试用例
3. 运行测试，确认测试失败
4. 提交当前状态："测试已编写，当前失败"

### 第2步：编写最小实现（绿）
1. 编写最简单的代码使测试通过
2. 不要过度设计，只写必要的代码
3. 运行测试，确认测试通过
4. 提交当前状态："实现已完成，测试通过"

### 第3步：重构
1. 检查代码是否有坏味道
2. 在保持测试通过的前提下重构
3. 运行测试确认没有回归
4. 提交当前状态："重构完成"

## 技术约束
- 严格遵循 TypeScript 严格模式
- 所有函数必须有返回类型声明
- 禁止使用 any 类型
- 函数圈复杂度不能超过 5
- 命名要有意义，使用 camelCase

## 验证清单（完成后勾选）
- [ ] 编写了失败的测试
- [ ] 编写了最小实现
- [ ] 所有测试通过 (npm test)
- [ ] 类型检查通过 (npm run build)
- [ ] 代码符合项目风格

## 输出格式
完成后，请以以下格式输出结果：

### 修改的文件
- 文件路径1
- 文件路径2

### 测试运行结果
✓ 通过 (x/x) 或 ✗ 失败

### 构建结果
✓ 成功 或 ✗ 失败

### 实现说明
简要描述实现思路和关键决策

---
开始工作！`
  }

  /**
   * 格式化审核反馈为 Prompt 片段
   */
  private formatReviewFeedback(review: ReviewResult): string {
    const failedChecks = Object.entries(review.checks)
      .filter(([, check]) => !check.passed)
      .map(([name, check]) => `- **${name}**: ${check.message}`)

    const comments = review.comments
      .filter(c => c.severity === 'error' || c.severity === 'warning')
      .map(c => `- [${c.severity.toUpperCase()}] ${c.file}:${c.line}: ${c.message}`)

    return `
## 上次审核反馈（必须修复）
**审核结果**: ❌ 未通过

### 未通过的检查项
${failedChecks.length > 0 ? failedChecks.join('\n') : '无'}

### 审核意见
${comments.length > 0 ? comments.join('\n') : '无具体意见'}

${review.retryInstructions ? `### 修改指导\n${review.retryInstructions}` : ''}
${review.criticalIssues && review.criticalIssues.length > 0 ? `\n### 关键问题（必须修复）\n${review.criticalIssues.map(i => `- ⚠️ ${i}`).join('\n')}` : ''}

---
`
  }

  /**
   * 创建 PreToolUse hook 用于路径验证
   */
  private createPathValidationHook() {
    return {
      matcher: '*',
      hooks: [
        async (input: Record<string, unknown>): Promise<{ hookSpecificOutput: PreToolUseHookSpecificOutput }> => {
          // 只处理 PreToolUse 事件
          if (input.hook_event_name !== 'PreToolUse') {
            return {
              hookSpecificOutput: {
                hookEventName: 'PreToolUse',
                permissionDecision: 'allow',
              },
            }
          }

          const toolName = input.tool_name as string
          const toolInput = (input.tool_input ?? {}) as Record<string, unknown>

          // 根据工具类型验证路径参数
          switch (toolName) {
            case 'Read': {
              const path = toolInput.path as string
              const validation = this.validatePath(path)
              if (!validation.valid) {
                return {
                  hookSpecificOutput: {
                    hookEventName: 'PreToolUse',
                    permissionDecision: 'deny',
                    permissionDecisionReason: validation.error,
                  },
                }
              }
              // 替换为规范化后的路径
              return {
                hookSpecificOutput: {
                  hookEventName: 'PreToolUse',
                  permissionDecision: 'allow',
                  updatedInput: { ...toolInput, path: validation.resolvedPath },
                },
              }
            }

            case 'Write': {
              const path = toolInput.path as string
              const validation = this.validatePath(path)
              if (!validation.valid) {
                return {
                  hookSpecificOutput: {
                    hookEventName: 'PreToolUse',
                    permissionDecision: 'deny',
                    permissionDecisionReason: validation.error,
                  },
                }
              }
              return {
                hookSpecificOutput: {
                  hookEventName: 'PreToolUse',
                  permissionDecision: 'allow',
                  updatedInput: { ...toolInput, path: validation.resolvedPath },
                },
              }
            }

            case 'Edit': {
              const path = toolInput.path as string
              const validation = this.validatePath(path)
              if (!validation.valid) {
                return {
                  hookSpecificOutput: {
                    hookEventName: 'PreToolUse',
                    permissionDecision: 'deny',
                    permissionDecisionReason: validation.error,
                  },
                }
              }
              return {
                hookSpecificOutput: {
                  hookEventName: 'PreToolUse',
                  permissionDecision: 'allow',
                  updatedInput: { ...toolInput, path: validation.resolvedPath },
                },
              }
            }

            case 'Bash': {
              const command = toolInput.command as string

              // 检查危险命令模式
              const dangerousPatterns = [
                /cd\s+\//,      // cd / 根目录
                /cd\s+~/,       // cd ~ home目录
                /cd\s+\.\./,    // cd .. 上级目录
                /rm\s+-rf\s+\//, // rm -rf /
              ]

              for (const pattern of dangerousPatterns) {
                if (pattern.test(command)) {
                  return {
                    hookSpecificOutput: {
                      hookEventName: 'PreToolUse',
                      permissionDecision: 'deny',
                      permissionDecisionReason: `命令包含危险操作: ${pattern}`,
                    },
                  }
                }
              }

              // 如果命令尝试 cd，验证目标目录
              const cdMatch = command.match(/^cd\s+(.+)$/)
              if (cdMatch) {
                const targetDir = cdMatch[1].trim()
                const validation = this.validatePath(targetDir)
                if (!validation.valid) {
                  return {
                    hookSpecificOutput: {
                      hookEventName: 'PreToolUse',
                      permissionDecision: 'deny',
                      permissionDecisionReason: validation.error,
                    },
                  }
                }
              }

              // 自动添加 cd 前缀，确保命令在工作区执行
              return {
                hookSpecificOutput: {
                  hookEventName: 'PreToolUse',
                  permissionDecision: 'allow',
                  updatedInput: {
                    ...toolInput,
                    command: `cd "${this.worktreePath}" && ${command}`,
                  },
                },
              }
            }

            case 'Glob': {
              // 限制搜索路径在工作区内
              if (toolInput.path) {
                const validation = this.validatePath(toolInput.path as string)
                if (!validation.valid) {
                  return {
                    hookSpecificOutput: {
                      hookEventName: 'PreToolUse',
                      permissionDecision: 'deny',
                      permissionDecisionReason: validation.error,
                    },
                  }
                }
                return {
                  hookSpecificOutput: {
                    hookEventName: 'PreToolUse',
                    permissionDecision: 'allow',
                    updatedInput: { ...toolInput, path: validation.resolvedPath },
                  },
                }
              }
              // 默认使用工作区路径
              return {
                hookSpecificOutput: {
                  hookEventName: 'PreToolUse',
                  permissionDecision: 'allow',
                  updatedInput: { ...toolInput, path: this.worktreePath },
                },
              }
            }

            case 'Grep': {
              // 限制搜索路径在工作区内
              if (toolInput.path) {
                const validation = this.validatePath(toolInput.path as string)
                if (!validation.valid) {
                  return {
                    hookSpecificOutput: {
                      hookEventName: 'PreToolUse',
                      permissionDecision: 'deny',
                      permissionDecisionReason: validation.error,
                    },
                  }
                }
                return {
                  hookSpecificOutput: {
                    hookEventName: 'PreToolUse',
                    permissionDecision: 'allow',
                    updatedInput: { ...toolInput, path: validation.resolvedPath },
                  },
                }
              }
              return {
                hookSpecificOutput: {
                  hookEventName: 'PreToolUse',
                  permissionDecision: 'allow',
                  updatedInput: { ...toolInput, path: this.worktreePath },
                },
              }
            }
          }

          // 允许执行其他工具
          return {
            hookSpecificOutput: {
              hookEventName: 'PreToolUse',
              permissionDecision: 'allow',
            },
          }
        },
      ],
    }
  }

  /**
   * 执行开发任务（使用 Claude Agent SDK）
   * 通过 PreToolUse hook 强制限制所有操作在 worktree 路径内
   * @param task - 开发任务
   * @param retryContext - 重试上下文（如果是重试）
   */
  async executeTask(task: DevTask, retryContext?: RetryContext): Promise<DevResult> {
    this.assignTask(task)

    try {
      const prompt = this.generatePrompt(task, retryContext)

      // 调用 Claude Agent SDK，使用 hook 拦截工具调用
      let output = ''

      for await (const message of query({
        prompt,
        options: {
          allowedTools: ['Read', 'Edit', 'Write', 'Bash', 'Glob', 'Grep'],
          permissionMode: 'acceptEdits',
          settingSources: ['project'],
          maxBudgetUsd: 10.0,
          maxTurns: 50,
          cwd: this.worktreePath, // 设置工作目录
          hooks: {
            PreToolUse: [this.createPathValidationHook()],
          },
        },
      })) {
        if ('result' in message && typeof message.result === 'string') {
          output += message.result
        }
      }

      return {
        ...this.parseSDKOutput(output),
        worktreePath: this.worktreePath,
      }
    } catch (err) {
      return {
        success: false,
        changedFiles: [],
        testPassed: false,
        buildPassed: false,
        summary: '',
        error: String(err),
        worktreePath: this.worktreePath,
      }
    } finally {
      this.releaseTask()
    }
  }

  /**
   * 执行重试任务（带上次审核意见）
   */
  async executeRetryTask(
    task: DevTask,
    reviewResult: ReviewResult,
    attemptNumber: number,
    maxRetries: number
  ): Promise<DevResult> {
    const retryContext: RetryContext = {
      attemptNumber,
      maxRetries,
      previousReview: reviewResult,
    }

    // 更新任务尝试记录
    task.currentAttempt = attemptNumber
    task.lastReviewResult = reviewResult

    return this.executeTask(task, retryContext)
  }

  /**
   * 解析 Claude Agent SDK 的输出
   */
  parseSDKOutput(output: string): DevResult {
    const result: DevResult = {
      success: false,
      changedFiles: [],
      testPassed: false,
      buildPassed: false,
      summary: '',
    }

    // 解析修改的文件
    const filesMatch = output.match(/### 修改的文件\n([\s\S]*?)(?=###|$)/)
    if (filesMatch) {
      const fileLines = filesMatch[1].split('\n')
      for (const line of fileLines) {
        const fileMatch = line.match(/- (.+)/)
        if (fileMatch) {
          result.changedFiles.push(fileMatch[1].trim())
        }
      }
    }

    // 解析测试结果
    const testMatch = output.match(/### 测试运行结果\n([\s\S]*?)(?=###|$)/)
    if (testMatch) {
      result.testPassed = testMatch[1].includes('✓') || testMatch[1].includes('通过')
    }

    // 解析构建结果
    const buildMatch = output.match(/### 构建结果\n([\s\S]*?)(?=###|$)/)
    if (buildMatch) {
      result.buildPassed = buildMatch[1].includes('✓') || buildMatch[1].includes('成功')
    }

    // 解析实现说明
    const summaryMatch = output.match(/### 实现说明\n([\s\S]*?)$/)
    if (summaryMatch) {
      result.summary = summaryMatch[1].trim()
    }

    // 判断整体成功
    result.success = result.testPassed && result.buildPassed && result.changedFiles.length > 0

    return result
  }
}
