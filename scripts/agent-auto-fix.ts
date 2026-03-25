#!/usr/bin/env tsx
/**
 * Agent 自动修复闭环示例脚本
 *
 * 使用方式:
 *   npx tsx scripts/agent-auto-fix.ts --pr 123 --repo myrepo --owner myorg
 */

import { createGitHubIntegration } from '../src/lib/github/integration'
import { createAutoFixer } from '../src/lib/github/auto-fix-agent'
import { TeamsOrchestrator } from '../src/lib/teams/orchestrator'

interface Args {
  pr: number
  repo: string
  owner: string
  token: string
}

function parseArgs(): Args {
  const args = process.argv.slice(2)
  const prIndex = args.indexOf('--pr')
  const repoIndex = args.indexOf('--repo')
  const ownerIndex = args.indexOf('--owner')
  const tokenIndex = args.indexOf('--token')

  if (prIndex === -1 || repoIndex === -1 || ownerIndex === -1) {
    console.log('用法: npx tsx scripts/agent-auto-fix.ts --pr 123 --repo myrepo --owner myorg [--token xxx]')
    process.exit(1)
  }

  return {
    pr: parseInt(args[prIndex + 1]),
    repo: args[repoIndex + 1],
    owner: args[ownerIndex + 1],
    token: tokenIndex !== -1 ? args[tokenIndex + 1] : process.env.GITHUB_TOKEN || '',
  }
}

async function main() {
  const args = parseArgs()

  if (!args.token) {
    console.error('错误: 需要提供 GitHub Token (--token 或 GITHUB_TOKEN 环境变量)')
    process.exit(1)
  }

  console.log(`🤖 Agent 自动修复启动`)
  console.log(`   PR: #${args.pr}`)
  console.log(`   Repo: ${args.owner}/${args.repo}`)
  console.log('')

  // 1. 创建依赖
  const orchestrator = new TeamsOrchestrator({ enableRealAgents: true })
  const integration = createGitHubIntegration(
    orchestrator,
    args.token,
    args.repo,
    args.owner
  )
  const autoFixer = createAutoFixer(integration, 3)

  // 2. 获取 PR 信息
  console.log('📋 获取 PR 信息...')
  const prResponse = await fetch(
    `https://api.github.com/repos/${args.owner}/${args.repo}/pulls/${args.pr}`,
    {
      headers: {
        Authorization: `Bearer ${args.token}`,
        Accept: 'application/vnd.github.v3+json',
      },
    }
  )

  if (!prResponse.ok) {
    throw new Error(`获取 PR 失败: ${prResponse.statusText}`)
  }

  const pr = (await prResponse.json()) as {
    head: { ref: string; sha: string }
    base: { ref: string }
    title: string
  }

  console.log(`   分支: ${pr.head.ref}`)
  console.log(`   标题: ${pr.title}`)
  console.log('')

  // 3. 运行自动修复闭环
  const result = await autoFixer.runAutoFixLoop(
    {
      prNumber: args.pr,
      branch: pr.head.ref,
      sha: pr.head.sha,
    },
    {
      waitForCI: true,
      autoCommit: true,
      onProgress: (stage, message) => {
        console.log(`${message}`)
      },
    }
  )

  // 4. 输出结果
  console.log('')
  console.log('═══════════════════════════════════════════════════════════════')
  if (result.success) {
    console.log('✅ 自动修复完成')
    console.log(`   修复文件: ${result.fixed.join(', ') || '无'}`)
    if (result.newSha) {
      console.log(`   新 Commit: ${result.newSha.slice(0, 7)}`)
    }
  } else {
    console.log('❌ 自动修复失败')
    console.log(`   原因: ${result.message}`)
    console.log('')
    console.log('💡 建议手动处理或检查日志')
  }
}

main().catch((err) => {
  console.error('错误:', err)
  process.exit(1)
})
