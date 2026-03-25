/**
 * GitHub Integration for Teams Code Review
 *
 * 将 Teams 并行开发系统与 GitHub PR 流程集成
 */

import type { TeamsOrchestrator } from '../teams/orchestrator'
import type { DevTask, ReviewResult } from '../teams/types'

interface PullRequestInfo {
  number: number
  branch: string
  baseBranch: string
  title: string
  description: string
  author: string
  changedFiles: string[]
}

interface GitHubReviewComment {
  path: string
  line: number
  message: string
  severity: 'error' | 'warning' | 'info'
}

/**
 * GitHub 代码审核集成器
 */
export class GitHubCodeReviewIntegration {
  private orchestrator: TeamsOrchestrator
  private githubToken: string
  private repo: string
  private owner: string

  constructor(
    orchestrator: TeamsOrchestrator,
    githubToken: string,
    repo: string,
    owner: string
  ) {
    this.orchestrator = orchestrator
    this.githubToken = githubToken
    this.repo = repo
    this.owner = owner
  }

  /**
   * 为 PR 创建并行开发任务
   */
  async createTasksFromPR(pr: PullRequestInfo): Promise<DevTask[]> {
    const tasks: DevTask[] = []

    // 根据变更文件创建任务
    for (const file of pr.changedFiles) {
      if (!file.match(/\.(ts|tsx|js|jsx)$/)) continue

      const task = this.orchestrator.addTask({
        title: `Review: ${file}`,
        description: `Code review for ${file}\n\nPR: ${pr.title}\nAuthor: ${pr.author}`,
        targetFiles: [file],
        estimatedComplexity: this.estimateComplexity(file),
        maxRetries: 2,
      })

      tasks.push(task)
    }

    return tasks
  }

  /**
   * 执行并行审核
   */
  async runParallelReview(
    pr: PullRequestInfo,
    onProgress?: (status: {
      total: number
      completed: number
      failed: number
      reviewing: number
    }) => void
  ): Promise<{
    passed: boolean
    results: Array<{
      file: string
      reviewResult: ReviewResult
    }>
    summary: string
  }> {
    // 1. 创建任务
    const tasks = await this.createTasksFromPR(pr)

    if (tasks.length === 0) {
      return {
        passed: true,
        results: [],
        summary: 'No code files to review',
      }
    }

    // 2. 注册 Agent
    this.registerAgents()

    // 3. 运行所有任务
    const completed: string[] = []
    const failed: string[] = []

    while (tasks.some(t => t.status !== 'completed' && t.status !== 'failed')) {
      await this.orchestrator.scheduleTasks()

      const status = this.orchestrator.getStatus()
      onProgress?.({
        total: status.totalTasks,
        completed: status.completedTasks,
        failed: status.failedTasks,
        reviewing: status.reviewingTasks,
      })

      // 等待一会儿
      await new Promise(r => setTimeout(r, 1000))
    }

    // 4. 收集结果
    const results: Array<{ file: string; reviewResult: ReviewResult }> = []

    for (const task of tasks) {
      const lastAttempt = task.attempts[task.attempts.length - 1]
      if (lastAttempt?.reviewResult) {
        results.push({
          file: task.targetFiles[0],
          reviewResult: lastAttempt.reviewResult,
        })
      }
    }

    const passed = results.every(r => r.reviewResult.passed)
    const summary = this.generateSummary(results)

    return {
      passed,
      results,
      summary,
    }
  }

  /**
   * 提交审核结果到 GitHub PR
   */
  async submitReviewToPR(
    prNumber: number,
    reviewResult: {
      passed: boolean
      results: Array<{ file: string; reviewResult: ReviewResult }>
      summary: string
    }
  ): Promise<void> {
    const { passed, results, summary } = reviewResult

    // 构建 PR 评论
    const body = this.buildPRComment(results, summary)

    // 提交评论 (使用 GitHub API)
    await this.createPRComment(prNumber, body)

    // 如果有具体代码评论，逐条提交
    for (const { file, reviewResult } of results) {
      for (const comment of reviewResult.comments) {
        await this.createReviewComment(prNumber, {
          path: file,
          line: comment.line,
          message: comment.message,
          severity: comment.severity,
        })
      }
    }

    // 设置 PR 状态检查
    await this.createStatusCheck(prNumber, passed, summary)
  }

  /**
   * 注册开发 Agent
   */
  private registerAgents(): void {
    // 注册 2 个开发 Agent 用于并行审核
    for (let i = 0; i < 2; i++) {
      this.orchestrator.registerAgent({
        id: `reviewer-${String(i + 1).padStart(3, '0')}`,
        type: 'reviewer',
        capabilities: ['review', 'eslint', 'typescript', 'security'],
        maxConcurrentTasks: 3,
      })
    }
  }

  /**
   * 估算文件复杂度
   */
  private estimateComplexity(filePath: string): 'S' | 'M' | 'L' | 'XL' {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fs = require('fs')
      const content = fs.readFileSync(filePath, 'utf-8')
      const lines = content.split('\n').length

      if (lines < 50) return 'S'
      if (lines < 150) return 'M'
      if (lines < 300) return 'L'
      return 'XL'
    } catch {
      return 'M'
    }
  }

  /**
   * 生成审核总结
   */
  private generateSummary(
    results: Array<{ file: string; reviewResult: ReviewResult }>
  ): string {
    const total = results.length
    const passed = results.filter(r => r.reviewResult.passed).length
    const failed = total - passed

    const totalComments = results.reduce(
      (sum, r) => sum + r.reviewResult.comments.length,
      0
    )

    return [
      `## AI Code Review Summary`,
      ``,
      `- **Total Files**: ${total}`,
      `- **Passed**: ${passed} ✅`,
      `- **Failed**: ${failed} ❌`,
      `- **Total Comments**: ${totalComments}`,
      ``,
      failed > 0
        ? `⚠️ **Action Required**: ${failed} file(s) need changes before merge.`
        : `✅ **All checks passed!** This PR is ready for human review.`,
    ].join('\n')
  }

  /**
   * 构建 PR 评论内容
   */
  private buildPRComment(
    results: Array<{ file: string; reviewResult: ReviewResult }>,
    summary: string
  ): string {
    const details = results
      .filter(r => !r.reviewResult.passed || r.reviewResult.comments.length > 0)
      .map(({ file, reviewResult }) => {
        const icon = reviewResult.passed ? '✅' : '❌'
        const comments = reviewResult.comments
          .map(
            c =>
              `  - **${c.severity.toUpperCase()}** Line ${c.line}: ${c.message} (${c.rule})`
          )
          .join('\n')

        return [`### ${icon} ${file}`, comments].join('\n')
      })
      .join('\n\n')

    return [summary, details ? '\n## Details\n\n' + details : ''].join('\n')
  }

  /**
   * 创建 PR 评论
   */
  private async createPRComment(prNumber: number, body: string): Promise<void> {
    const response = await fetch(
      `https://api.github.com/repos/${this.owner}/${this.repo}/issues/${prNumber}/comments`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.githubToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/vnd.github.v3+json',
        },
        body: JSON.stringify({ body }),
      }
    )

    if (!response.ok) {
      throw new Error(`Failed to create comment: ${response.statusText}`)
    }
  }

  /**
   * 创建代码审查评论
   */
  private async createReviewComment(
    prNumber: number,
    comment: GitHubReviewComment
  ): Promise<void> {
    // 这里可以实现逐行评论
    console.log(`Review comment: ${comment.path}:${comment.line} - ${comment.message}`)
  }

  /**
   * 创建状态检查
   */
  private async createStatusCheck(
    prNumber: number,
    passed: boolean,
    description: string
  ): Promise<void> {
    // 获取 PR 的 SHA
    const prResponse = await fetch(
      `https://api.github.com/repos/${this.owner}/${this.repo}/pulls/${prNumber}`,
      {
        headers: {
          Authorization: `Bearer ${this.githubToken}`,
          Accept: 'application/vnd.github.v3+json',
        },
      }
    )

    if (!prResponse.ok) {
      throw new Error(`Failed to get PR: ${prResponse.statusText}`)
    }

    const pr = await prResponse.json()
    const sha = pr.head.sha

    // 创建状态检查
    const response = await fetch(
      `https://api.github.com/repos/${this.owner}/${this.repo}/statuses/${sha}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.githubToken}`,
          'Content-Type': 'application/json',
          Accept: 'application/vnd.github.v3+json',
        },
        body: JSON.stringify({
          state: passed ? 'success' : 'failure',
          target_url: `https://github.com/${this.owner}/${this.repo}/pull/${prNumber}/checks`,
          description,
          context: 'teams-ai-review',
        }),
      }
    )

    if (!response.ok) {
      throw new Error(`Failed to create status: ${response.statusText}`)
    }
  }

  /**
   * 获取 PR 的 GitHub Actions 检查运行结果
   * Agent 可以通过此方法感知 CI 失败原因
   */
  async getCheckRuns(prNumber: number): Promise<{
    total: number
    passed: number
    failed: number
    pending: number
    details: Array<{
      name: string
      status: string
      conclusion: string | null
      output: string
      url: string
    }>
  }> {
    // 1. 获取 PR 的最新 commit SHA
    const prResponse = await fetch(
      `https://api.github.com/repos/${this.owner}/${this.repo}/pulls/${prNumber}`,
      {
        headers: {
          Authorization: `Bearer ${this.githubToken}`,
          Accept: 'application/vnd.github.v3+json',
        },
      }
    )

    if (!prResponse.ok) {
      throw new Error(`Failed to get PR: ${prResponse.statusText}`)
    }

    const pr = (await prResponse.json()) as { head: { sha: string } }
    const sha = pr.head.sha

    // 2. 获取检查运行结果
    const checksResponse = await fetch(
      `https://api.github.com/repos/${this.owner}/${this.repo}/commits/${sha}/check-runs`,
      {
        headers: {
          Authorization: `Bearer ${this.githubToken}`,
          Accept: 'application/vnd.github.v3+json',
        },
      }
    )

    if (!checksResponse.ok) {
      throw new Error(`Failed to get check runs: ${checksResponse.statusText}`)
    }

    const checks = (await checksResponse.json()) as {
      check_runs: Array<{
        name: string
        status: string
        conclusion: string | null
        output: { title?: string; summary?: string }
        html_url: string
      }>
    }

    // 3. 统计结果
    const details = checks.check_runs.map(run => ({
      name: run.name,
      status: run.status,
      conclusion: run.conclusion,
      output: `${run.output.title || ''}\n${run.output.summary || ''}`,
      url: run.html_url,
    }))

    const passed = details.filter(d => d.conclusion === 'success').length
    const failed = details.filter(d => d.conclusion === 'failure' || d.conclusion === 'cancelled').length
    const pending = details.filter(d => d.status !== 'completed').length

    return {
      total: details.length,
      passed,
      failed,
      pending,
      details,
    }
  }

  /**
   * 分析 CI 失败原因并提供修复建议
   */
  async analyzeCIFailure(prNumber: number): Promise<{
    canAutoFix: boolean
    issues: Array<{
      check: string
      reason: string
      suggestion: string
    }>
  }> {
    const checks = await this.getCheckRuns(prNumber)

    const issues = checks.details
      .filter(d => d.conclusion === 'failure')
      .map(d => {
        // 根据检查名称分析失败原因
        let suggestion = '请查看详细日志并手动修复'

        if (d.name.includes('Code Quality')) {
          suggestion = '运行 `npm run lint:fix` 自动修复 ESLint 错误，然后提交修改'
        } else if (d.name.includes('Test')) {
          suggestion = '运行 `npm test` 查看失败的测试，修复后重新提交'
        } else if (d.name.includes('Build')) {
          suggestion = '运行 `npm run build` 查看构建错误，修复 TypeScript 或配置问题'
        } else if (d.name.includes('Security')) {
          suggestion = '运行 `npm audit` 查看安全漏洞，执行 `npm audit fix` 或手动更新依赖'
        } else if (d.name.includes('Prettier')) {
          suggestion = '运行 `npx prettier --write .` 格式化代码后重新提交'
        }

        return {
          check: d.name,
          reason: d.output.trim() || '检查失败，详情见日志',
          suggestion,
        }
      })

    // 判断是否可以自动修复
    const canAutoFix = issues.every(i =>
      i.check.includes('Code Quality') ||
      i.check.includes('Prettier') ||
      (i.check.includes('Security') && !i.reason.includes('critical'))
    )

    return { canAutoFix, issues }
  }
}

/**
 * 创建 GitHub 集成的工厂函数
 */
export function createGitHubIntegration(
  orchestrator: TeamsOrchestrator,
  githubToken: string,
  repo: string,
  owner: string
): GitHubCodeReviewIntegration {
  return new GitHubCodeReviewIntegration(orchestrator, githubToken, repo, owner)
}
