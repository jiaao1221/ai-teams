/**
 * 提交协调器 (Submission Coordinator)
 *
 * 职责：
 * 1. 监控所有代码提交状态
 * 2. 收集门禁/检视失败原因
 * 3. 分配修复任务给合适的 Agent
 * 4. 跟踪修复进度直到通过
 * 5. 处理 Agent 崩溃/失联的恢复
 */

import type { GitHubCodeReviewIntegration } from '../github/integration'
import type { AgentPool } from './agent-pool'

interface Submission {
  id: string
  prNumber: number
  branch: string
  sha: string
  author: string // 原始提交者 agent ID
  status: 'pending' | 'ci_running' | 'ci_failed' | 'review_failed' | 'fixing' | 'passed'
  failures: FailureRecord[]
  fixAttempts: number
  assignedFixer: string | null // 当前分配修复的 agent
  createdAt: Date
  updatedAt: Date
}

interface FailureRecord {
  type: 'ci' | 'review' | 'lint' | 'test' | 'build' | 'security'
  source: string // 哪个检查/检视人
  message: string
  details?: Record<string, unknown>
  timestamp: Date
}


/**
 * 提交协调器
 */
export class SubmissionCoordinator {
  private submissions: Map<string, Submission> = new Map()
  private agentPool: AgentPool
  private githubIntegration: GitHubCodeReviewIntegration
  private checkInterval: NodeJS.Timeout | null = null
  private isRunning = false

  constructor(
    agentPool: AgentPool,
    githubIntegration: GitHubCodeReviewIntegration
  ) {
    this.agentPool = agentPool
    this.githubIntegration = githubIntegration
  }

  /**
   * 启动协调器
   */
  start(pollInterval = 30000): void {
    if (this.isRunning) return

    this.isRunning = true
    console.log('[Coordinator] 启动提交协调器')

    // 定期轮询检查所有提交状态
    this.checkInterval = setInterval(() => {
      this.checkAllSubmissions()
    }, pollInterval)

    // 立即执行一次检查
    this.checkAllSubmissions()
  }

  /**
   * 停止协调器
   */
  stop(): void {
    this.isRunning = false
    if (this.checkInterval) {
      clearInterval(this.checkInterval)
      this.checkInterval = null
    }
    console.log('[Coordinator] 停止提交协调器')
  }

  /**
   * 注册新提交
   */
  async registerSubmission(params: {
    prNumber: number
    branch: string
    sha: string
    author: string
  }): Promise<Submission> {
    const id = `${params.prNumber}-${params.sha.slice(0, 7)}`

    const submission: Submission = {
      id,
      prNumber: params.prNumber,
      branch: params.branch,
      sha: params.sha,
      author: params.author,
      status: 'pending',
      failures: [],
      fixAttempts: 0,
      assignedFixer: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    }

    this.submissions.set(id, submission)
    console.log(`[Coordinator] 注册新提交: ${id} (作者: ${params.author})`)

    // 立即开始监控
    await this.checkSubmission(submission)

    return submission
  }

  /**
   * 检查所有提交的状态
   */
  private async checkAllSubmissions(): Promise<void> {
    const pendingSubmissions = Array.from(this.submissions.values()).filter(
      (s) => s.status !== 'passed' && s.status !== 'ci_failed' && s.fixAttempts < 3
    )

    for (const submission of pendingSubmissions) {
      await this.checkSubmission(submission)
    }
  }

  /**
   * 检查单个提交状态
   */
  private async checkSubmission(submission: Submission): Promise<void> {
    try {
      // 1. 获取 CI 状态
      const ciStatus = await this.githubIntegration.getCheckRuns(submission.prNumber)

      // 2. 检查是否还在运行
      if (ciStatus.pending > 0) {
        if (submission.status !== 'ci_running') {
          submission.status = 'ci_running'
          submission.updatedAt = new Date()
          console.log(
            `[Coordinator] PR #${submission.prNumber} CI 检查中: ${ciStatus.passed}/${ciStatus.total} 通过, ${ciStatus.pending} 进行中`
          )
        }
        return
      }

      // 3. CI 完成，分析结果
      if (ciStatus.failed > 0) {
        // 有新的失败
        const analysis = await this.githubIntegration.analyzeCIFailure(submission.prNumber)

        // 记录新的失败
        for (const issue of analysis.issues) {
          // 检查是否已经记录过相同的失败
          const alreadyRecorded = submission.failures.some(
            (f) => f.source === issue.check && f.message === issue.reason
          )

          if (!alreadyRecorded) {
            submission.failures.push({
              type: this.mapCheckType(issue.check),
              source: issue.check,
              message: issue.reason,
              timestamp: new Date(),
            })
            console.log(
              `[Coordinator] PR #${submission.prNumber} 新的失败: [${issue.check}] ${issue.reason}`
            )
          }
        }

        // 4. 分配修复任务
        if (submission.status !== 'fixing' && submission.fixAttempts < 3) {
          await this.assignFixTask(submission, analysis)
        }
      } else if (ciStatus.passed === ciStatus.total && ciStatus.total > 0) {
        // 全部通过
        if (submission.status !== 'passed') {
          submission.status = 'passed'
          submission.updatedAt = new Date()
          console.log(
            `[Coordinator] PR #${submission.prNumber} 全部通过! 共尝试 ${submission.fixAttempts} 次`
          )

          // 通知原始作者
          await this.notifyAuthor(submission, {
            type: 'success',
            message: `✅ 你的 PR #${submission.prNumber} 已通过所有检查`,
          })
        }
      }
    } catch (err) {
      console.error(`[Coordinator] 检查提交 ${submission.id} 失败:`, err)
    }
  }

  /**
   * 分配修复任务
   */
  private async assignFixTask(
    submission: Submission,
    analysis: { canAutoFix: boolean; issues: Array<{ check: string; suggestion: string }> }
  ): Promise<void> {
    submission.status = 'fixing'
    submission.fixAttempts++
    submission.updatedAt = new Date()

    // 1. 优先尝试分配给原始作者
    const originalAgent = this.agentPool.getAgent(submission.author)

    if (originalAgent && !originalAgent.isBusy) {
      submission.assignedFixer = submission.author
      console.log(
        `[Coordinator] 分配修复任务给原始作者 ${submission.author} (尝试 #${submission.fixAttempts})`
      )
    } else {
      // 2. 原始作者忙，分配给其他可用 agent
      const availableAgent = this.agentPool.findAvailableAgent(['fix', 'eslint', 'typescript'])
      if (availableAgent) {
        submission.assignedFixer = availableAgent.id
        console.log(
          `[Coordinator] 分配修复任务给 ${availableAgent.id} (原始作者 ${submission.author} 忙)`
        )
      } else {
        // 3. 没有可用 agent，加入队列等待
        console.log(`[Coordinator] 没有可用 agent，PR #${submission.prNumber} 修复任务进入队列`)
        submission.status = 'ci_failed'
        return
      }
    }

    // 4. 发送修复任务
    await this.sendFixTask(submission, analysis)
  }

  /**
   * 发送修复任务给 agent
   */
  private async sendFixTask(
    submission: Submission,
    analysis: { canAutoFix: boolean; issues: Array<{ check: string; suggestion: string }> }
  ): Promise<void> {
    const fixer = this.agentPool.getAgent(submission.assignedFixer!)
    if (!fixer) return

    // 构建修复任务
    const fixTask = {
      type: 'fix',
      submissionId: submission.id,
      prNumber: submission.prNumber,
      branch: submission.branch,
      failures: submission.failures.map((f) => ({
        type: f.type,
        source: f.source,
        message: f.message,
        suggestion: this.getFixSuggestion(f),
      })),
      canAutoFix: analysis.canAutoFix,
      attempt: submission.fixAttempts,
      maxAttempts: 3,
    }

    console.log(`[Coordinator] 发送修复任务给 ${fixer.id}:`, JSON.stringify(fixTask, null, 2))

    // 这里应该通过某种消息机制通知 agent
    // 简化实现：直接调用 agent 的 fix 方法
    await this.executeFix(fixer, submission, fixTask)
  }

  /**
   * 执行修复
   */
  private async executeFix(
    agent: { id: string; fix?: (task: unknown) => Promise<{ success: boolean; sha?: string }> },
    submission: Submission,
    task: unknown
  ): Promise<void> {
    try {
      // 通知原始作者正在修复
      if (agent.id !== submission.author) {
        await this.notifyAuthor(submission, {
          type: 'info',
          message: `🔄 Agent ${agent.id} 正在帮你修复 PR #${submission.prNumber} 的问题 (尝试 #${submission.fixAttempts})`,
        })
      }

      // 执行修复
      const result = await agent.fix?.(task)

      if (result?.success) {
        console.log(`[Coordinator] Agent ${agent.id} 修复成功，新 SHA: ${result.sha}`)
        submission.sha = result.sha || submission.sha
        submission.status = 'pending' // 重新进入等待 CI 状态
        submission.assignedFixer = null
        submission.failures = [] // 清空失败记录，等待新的 CI 结果
      } else {
        console.log(`[Coordinator] Agent ${agent.id} 修复失败`)
        submission.status = 'ci_failed'
        submission.assignedFixer = null

        // 如果还有重试次数，稍后会再次尝试
      }
    } catch (err) {
      console.error(`[Coordinator] Agent ${agent.id} 执行修复时出错:`, err)
      submission.status = 'ci_failed'
      submission.assignedFixer = null
    }

    submission.updatedAt = new Date()
  }

  /**
   * 通知原始作者
   */
  private async notifyAuthor(
    submission: Submission,
    notification: { type: 'success' | 'info' | 'error'; message: string }
  ): Promise<void> {
    console.log(`[Coordinator] 通知 ${submission.author}: ${notification.message}`)
    // 这里可以实现 WebSocket、消息队列等通知机制
  }

  /**
   * 获取修复建议
   */
  private getFixSuggestion(failure: FailureRecord): string {
    const suggestions: Record<string, string> = {
      lint: '运行 `npm run lint:fix` 自动修复代码风格问题',
      format: '运行 `npx prettier --write .` 格式化代码',
      test: '运行 `npm test` 查看失败的测试并修复',
      build: '运行 `npm run build` 检查 TypeScript 和构建错误',
      security: '运行 `npm audit fix` 修复安全漏洞',
    }

    return suggestions[failure.type] || '请查看详细日志并手动修复'
  }

  /**
   * 映射检查类型
   */
  private mapCheckType(checkName: string): FailureRecord['type'] {
    if (checkName.includes('Code Quality') || checkName.includes('ESLint')) return 'lint'
    if (checkName.includes('Test')) return 'test'
    if (checkName.includes('Build')) return 'build'
    if (checkName.includes('Security')) return 'security'
    return 'ci'
  }

  /**
   * 获取所有提交状态
   */
  getStatus(): {
    total: number
    pending: number
    ciRunning: number
    ciFailed: number
    fixing: number
    passed: number
  } {
    const all = Array.from(this.submissions.values())
    return {
      total: all.length,
      pending: all.filter((s) => s.status === 'pending').length,
      ciRunning: all.filter((s) => s.status === 'ci_running').length,
      ciFailed: all.filter((s) => s.status === 'ci_failed').length,
      fixing: all.filter((s) => s.status === 'fixing').length,
      passed: all.filter((s) => s.status === 'passed').length,
    }
  }

  /**
   * 获取某个 agent 的所有提交
   */
  getSubmissionsByAuthor(author: string): Submission[] {
    return Array.from(this.submissions.values()).filter((s) => s.author === author)
  }
}

/**
 * 创建协调器的工厂函数
 */
export function createSubmissionCoordinator(
  agentPool: AgentPool,
  githubIntegration: GitHubCodeReviewIntegration
): SubmissionCoordinator {
  return new SubmissionCoordinator(agentPool, githubIntegration)
}
