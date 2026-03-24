/**
 * GitHub Webhook Handler
 *
 * 处理 GitHub PR 事件，触发自动代码审核
 */

import { NextRequest } from 'next/server'
import { TeamsOrchestrator } from '@/lib/teams/orchestrator'
import { createGitHubIntegration } from '@/lib/github/integration'

export const runtime = 'nodejs'

// GitHub Webhook Secret (用于验证请求)
const WEBHOOK_SECRET = process.env.GITHUB_WEBHOOK_SECRET
const GITHUB_TOKEN = process.env.GITHUB_TOKEN

/**
 * 验证 GitHub Webhook 签名
 */
function verifySignature(body: string, signature: string): boolean {
  if (!WEBHOOK_SECRET) {
    console.warn('GITHUB_WEBHOOK_SECRET not set, skipping verification')
    return true
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const crypto = require('crypto')
  const hmac = crypto.createHmac('sha256', WEBHOOK_SECRET)
  hmac.update(body)
  const digest = `sha256=${hmac.digest('hex')}`

  return crypto.timingSafeEqual(Buffer.from(digest), Buffer.from(signature))
}

/**
 * POST /api/github/webhook
 * 处理 GitHub Webhook 事件
 */
export async function POST(req: NextRequest): Promise<Response> {
  try {
    // 1. 验证签名
    const signature = req.headers.get('x-hub-signature-256')
    if (!signature) {
      return Response.json({ error: 'Missing signature' }, { status: 401 })
    }

    const body = await req.text()
    if (!verifySignature(body, signature)) {
      return Response.json({ error: 'Invalid signature' }, { status: 401 })
    }

    // 2. 解析事件
    const event = req.headers.get('x-github-event')
    const payload = JSON.parse(body)

    console.log(`Received GitHub event: ${event}`)

    // 3. 处理 PR 事件
    if (event === 'pull_request') {
      await handlePullRequestEvent(payload)
    }

    return Response.json({ success: true })
  } catch (err) {
    console.error('Webhook handler error:', err)
    return Response.json({ error: String(err) }, { status: 500 })
  }
}

/**
 * 处理 Pull Request 事件
 */
async function handlePullRequestEvent(payload: Record<string, unknown>): Promise<void> {
  const action = payload.action as string
  const pr = payload.pull_request as Record<string, unknown> | undefined

  if (!pr) return

  // 只处理这些动作
  if (!['opened', 'synchronize', 'reopened'].includes(action)) {
    return
  }

  const prNumber = pr.number as number
  const repo = (payload.repository as Record<string, unknown>)?.name as string
  const owner = ((payload.repository as Record<string, unknown>)?.owner as Record<string, unknown>)?.login as string

  console.log(`Processing PR #${prNumber}: ${pr.title}`)

  // 获取变更文件列表
  const files = await getChangedFiles(owner, repo, prNumber)

  // 创建 GitHub 集成
  const orchestrator = new TeamsOrchestrator({ enableRealAgents: true })
  const integration = createGitHubIntegration(
    orchestrator,
    GITHUB_TOKEN || '',
    repo,
    owner
  )

  // 运行并行审核
  const result = await integration.runParallelReview(
    {
      number: prNumber,
      branch: (pr.head as Record<string, unknown>)?.ref as string,
      baseBranch: (pr.base as Record<string, unknown>)?.ref as string,
      title: pr.title as string,
      description: pr.body as string,
      author: (pr.user as Record<string, unknown>)?.login as string,
      changedFiles: files,
    },
    (status) => {
      console.log(`Review progress: ${status.completed}/${status.total} completed`)
    }
  )

  // 提交审核结果到 PR
  await integration.submitReviewToPR(prNumber, result)

  console.log(`Review completed for PR #${prNumber}: ${result.passed ? 'PASSED' : 'FAILED'}`)
}

/**
 * 获取 PR 变更文件
 */
async function getChangedFiles(
  owner: string,
  repo: string,
  prNumber: number
): Promise<string[]> {
  const response = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/pulls/${prNumber}/files`,
    {
      headers: {
        Authorization: `Bearer ${GITHUB_TOKEN}`,
        Accept: 'application/vnd.github.v3+json',
      },
    }
  )

  if (!response.ok) {
    throw new Error(`Failed to get PR files: ${response.statusText}`)
  }

  const files = (await response.json()) as Array<{ filename: string; status: string }>
  return files
    .filter(f => f.status !== 'removed')
    .map(f => f.filename)
}
