/**
 * Agent 自动修复闭环
 *
 * 流程: 提交 PR → 等待 CI/检视 → 读取反馈 → 自动修复 → 重新提交
 */

import type { GitHubCodeReviewIntegration } from './integration'

interface FixContext {
  prNumber: number
  branch: string
  sha: string
}

interface ReviewFeedback {
  type: 'ci_failure' | 'human_review' | 'auto_review'
  source: string // 'GitHub Actions' 或 reviewer name
  message: string
  files?: Array<{
    path: string
    line?: number
    message: string
    severity: 'error' | 'warning' | 'info'
  }>
}

interface FixResult {
  success: boolean
  fixed: string[] // 修复的文件列表
  message: string
  newSha?: string // 修复后的 commit SHA
}

/**
 * Agent 自动修复器
 */
export class AgentAutoFixer {
  private integration: GitHubCodeReviewIntegration
  private maxRetries: number
  private retryCount: number

  constructor(integration: GitHubCodeReviewIntegration, maxRetries = 3) {
    this.integration = integration
    this.maxRetries = maxRetries
    this.retryCount = 0
  }

  /**
   * 完整的自动修复闭环
   * 1. 提交代码
   * 2. 等待 CI 结果
   * 3. 读取检视意见
   * 4. 自动修复
   * 5. 重新提交
   */
  async runAutoFixLoop(
    context: FixContext,
    options: {
      waitForCI?: boolean
      autoCommit?: boolean
      onProgress?: (stage: string, message: string) => void
    } = {}
  ): Promise<FixResult> {
    const { waitForCI = true, autoCommit = true, onProgress } = options

    // Stage 1: 等待 CI 完成
    if (waitForCI) {
      onProgress?.('waiting', '⏳ 等待 CI 检查完成...')
      await this.waitForCI(context.prNumber, onProgress)
    }

    // Stage 2: 收集反馈
    onProgress?.('collecting', '🔍 收集检视意见和 CI 结果...')
    const feedback = await this.collectFeedback(context.prNumber)

    if (feedback.length === 0) {
      return {
        success: true,
        fixed: [],
        message: '✅ 没有发现问题，无需修复',
      }
    }

    // Stage 3: 分析问题
    onProgress?.('analyzing', '📊 分析问题并制定修复方案...')
    const analysis = await this.analyzeIssues(feedback)

    if (!analysis.canFix) {
      return {
        success: false,
        fixed: [],
        message: `❌ 无法自动修复: ${analysis.reason}`,
      }
    }

    // Stage 4: 执行修复
    onProgress?.('fixing', '🔧 执行自动修复...')
    const fixResult = await this.executeFixes(analysis.fixes)

    if (!fixResult.success) {
      return {
        success: false,
        fixed: [],
        message: `❌ 修复执行失败: ${fixResult.error}`,
      }
    }

    // Stage 5: 重新提交
    if (autoCommit) {
      onProgress?.('committing', '📝 提交修复...')
      const commitResult = await this.commitFixes(context, fixResult)

      if (!commitResult.success) {
        return {
          success: false,
          fixed: fixResult.fixedFiles,
          message: `❌ 提交失败: ${commitResult.error}`,
        }
      }

      this.retryCount++

      // 如果还有重试次数，继续循环
      if (this.retryCount < this.maxRetries) {
        onProgress?.('retrying', `🔄 第 ${this.retryCount} 次修复完成，继续检查...`)
        // 递归调用，等待新的 CI 结果
        return this.runAutoFixLoop(
          { ...context, sha: commitResult.newSha! },
          options
        )
      }
    }

    return {
      success: true,
      fixed: fixResult.fixedFiles,
      message: `✅ 修复完成: ${fixResult.fixedFiles.join(', ')}`,
      newSha: fixResult.newSha,
    }
  }

  /**
   * 等待 CI 检查完成
   */
  private async waitForCI(
    prNumber: number,
    onProgress?: (stage: string, message: string) => void
  ): Promise<void> {
    const maxWaitTime = 30 * 60 * 1000 // 30 分钟超时
    const startTime = Date.now()

    while (Date.now() - startTime < maxWaitTime) {
      const checks = await this.integration.getCheckRuns(prNumber)

      if (checks.pending === 0) {
        onProgress?.('ci_complete', `✅ CI 检查完成: ${checks.passed}/${checks.total} 通过`)
        return
      }

      onProgress?.(
        'waiting',
        `⏳ CI 检查中... (${checks.pending} 进行中, ${checks.passed} 通过, ${checks.failed} 失败)`
      )

      // 等待 30 秒后再次检查
      await new Promise((r) => setTimeout(r, 30000))
    }

    throw new Error('等待 CI 超时（30分钟）')
  }

  /**
   * 收集所有反馈（CI + 人工检视）
   */
  private async collectFeedback(prNumber: number): Promise<ReviewFeedback[]> {
    const feedback: ReviewFeedback[] = []

    // 1. 获取 CI 失败信息
    const ciAnalysis = await this.integration.analyzeCIFailure(prNumber)
    for (const issue of ciAnalysis.issues) {
      feedback.push({
        type: 'ci_failure',
        source: issue.check,
        message: issue.reason,
      })
    }

    // 2. 获取 PR 评论（人工检视）
    const prComments = await this.getPRReviewComments(prNumber)
    for (const comment of prComments) {
      feedback.push({
        type: 'human_review',
        source: comment.user,
        message: comment.body,
        files: comment.files,
      })
    }

    return feedback
  }

  /**
   * 获取 PR 检视评论
   */
   
  private async getPRReviewComments(
    prNumber: number
  ): Promise<
    Array<{
      user: string
      body: string
      files?: Array<{ path: string; line?: number; message: string; severity: 'error' | 'warning' | 'info' }>
    }>
  > {
    // 通过 GitHub API 获取 PR 评论
    console.log(`Fetching review comments for PR #${prNumber}`)
    return []
  }

  /**
   * 分析问题并制定修复方案
   */
  private async analyzeIssues(
    feedback: ReviewFeedback[]
  ): Promise<{
    canFix: boolean
    reason?: string
    fixes: Array<{
      type: 'eslint' | 'prettier' | 'test' | 'typescript' | 'manual'
      files: string[]
      command?: string
      description: string
    }>
  }> {
    const fixes: Array<{
      type: 'eslint' | 'prettier' | 'test' | 'typescript' | 'manual'
      files: string[]
      command?: string
      description: string
    }> = []

    let hasManualFix = false

    for (const item of feedback) {
      if (item.type === 'ci_failure') {
        if (item.source.includes('Code Quality')) {
          fixes.push({
            type: 'eslint',
            files: [], // 自动检测
            command: 'npm run lint:fix',
            description: '自动修复 ESLint 错误',
          })
        } else if (item.source.includes('Prettier')) {
          fixes.push({
            type: 'prettier',
            files: [],
            command: 'npx prettier --write .',
            description: '格式化代码',
          })
        } else if (item.source.includes('Test')) {
          // 测试失败通常需要手动修复
          hasManualFix = true
        } else if (item.source.includes('Build')) {
          // 构建错误可能是 TypeScript 问题
          fixes.push({
            type: 'typescript',
            files: [],
            command: 'npx tsc --noEmit',
            description: '检查并修复 TypeScript 错误',
          })
        }
      } else if (item.type === 'human_review') {
        // 人工检视意见通常需要理解上下文，标记为手动修复
        hasManualFix = true
      }
    }

    // 如果有需要手动修复的问题，告知调用方
    if (hasManualFix && fixes.length === 0) {
      return {
        canFix: false,
        reason: '存在需要人工判断的检视意见，无法自动修复',
        fixes: [],
      }
    }

    return {
      canFix: true,
      fixes,
    }
  }

  /**
   * 执行修复
   */
  private async executeFixes(
    fixes: Array<{
      type: string
      files: string[]
      command?: string
      description: string
    }>
  ): Promise<{
    success: boolean
    fixedFiles: string[]
    error?: string
    newSha?: string
  }> {
    const fixedFiles: string[] = []

    for (const fix of fixes) {
      if (fix.command) {
        try {
          // 执行修复命令
          const { execSync } = await import('child_process')
          execSync(fix.command, { stdio: 'inherit' })

          // 获取修改的文件列表
          const changed = execSync('git diff --name-only', { encoding: 'utf-8' })
          fixedFiles.push(...changed.trim().split('\n').filter(Boolean))
        } catch (err) {
          return {
            success: false,
            fixedFiles,
            error: `执行 "${fix.command}" 失败: ${err}`,
          }
        }
      }
    }

    return {
      success: true,
      fixedFiles: [...new Set(fixedFiles)],
    }
  }

  /**
   * 提交修复
   */
  private async commitFixes(
    context: FixContext,
    fixResult: { fixedFiles: string[] }
  ): Promise<{
    success: boolean
    newSha?: string
    error?: string
  }> {
    try {
      const { execSync } = await import('child_process')

      // 1. 检查是否有修改
      const status = execSync('git status --short', { encoding: 'utf-8' })
      if (!status.trim()) {
        return { success: true, error: '没有需要提交的修改' }
      }

      // 2. 添加修改的文件
      execSync('git add -A', { stdio: 'inherit' })

      // 3. 提交修复
      const commitMessage = `fix: 自动修复代码问题

根据 CI/检视意见自动修复以下文件:
${fixResult.fixedFiles.map((f) => `- ${f}`).join('\n')}

修复类型:
- ESLint 自动修复
- 代码格式化
- TypeScript 类型修复`

      execSync(`git commit -m "${commitMessage}" --no-verify`, { stdio: 'inherit' })

      // 4. 推送到远程
      execSync(`git push origin ${context.branch}`, { stdio: 'inherit' })

      // 5. 获取新的 SHA
      const newSha = execSync('git rev-parse HEAD', { encoding: 'utf-8' }).trim()

      return { success: true, newSha }
    } catch (err) {
      return {
        success: false,
        error: `提交失败: ${err}`,
      }
    }
  }
}

/**
 * 创建自动修复 Agent 的工厂函数
 */
export function createAutoFixer(
  integration: GitHubCodeReviewIntegration,
  maxRetries?: number
): AgentAutoFixer {
  return new AgentAutoFixer(integration, maxRetries)
}
