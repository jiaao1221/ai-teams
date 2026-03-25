#!/usr/bin/env tsx
/**
 * Submission Coordinator 使用示例
 *
 * 演示协调器如何：
 * 1. 监控所有代码提交
 * 2. 收集门禁失败原因
 * 3. 分配修复任务给合适的 Agent
 * 4. 跟踪修复进度
 */

import { createSubmissionCoordinator } from '../src/lib/teams/submission-coordinator'
import { AgentPool } from '../src/lib/teams/agent-pool'
import { createGitHubIntegration } from '../src/lib/github/integration'
import { TeamsOrchestrator } from '../src/lib/teams/orchestrator'

async function main() {
  console.log('═══════════════════════════════════════════════════════════════')
  console.log('🤖 Submission Coordinator Demo')
  console.log('═══════════════════════════════════════════════════════════════\n')

  // 1. 初始化组件
  const orchestrator = new TeamsOrchestrator({ enableRealAgents: false })
  const agentPool = new AgentPool()
  const githubIntegration = createGitHubIntegration(
    orchestrator,
    process.env.GITHUB_TOKEN || '',
    process.env.REPO || 'my-repo',
    process.env.OWNER || 'my-org'
  )

  // 2. 注册 Agent
  console.log('注册 Agent...')
  agentPool.register({
    id: 'agent-dev-01',
    type: 'developer',
    capabilities: ['typescript', 'react', 'fix', 'eslint'],
    maxConcurrentTasks: 2,
  })
  agentPool.register({
    id: 'agent-dev-02',
    type: 'developer',
    capabilities: ['typescript', 'node', 'fix', 'test'],
    maxConcurrentTasks: 2,
  })
  agentPool.register({
    id: 'agent-senior-01',
    type: 'developer',
    capabilities: ['typescript', 'architecture', 'review', 'fix'],
    maxConcurrentTasks: 1,
  })
  console.log(`✅ 已注册 ${agentPool.getStats().total} 个 agent\n`)

  // 3. 创建协调器
  const coordinator = createSubmissionCoordinator(agentPool, githubIntegration)

  // 4. 模拟提交代码
  console.log('═══════════════════════════════════════════════════════════════')
  console.log('📤 Agent 提交代码')
  console.log('═══════════════════════════════════════════════════════════════\n')

  const submission1 = await coordinator.registerSubmission({
    prNumber: 123,
    branch: 'feature-login',
    sha: 'abc123def456',
    author: 'agent-dev-01',
  })
  console.log(`✅ Agent agent-dev-01 提交 PR #123`)
  console.log(`   分支: ${submission1.branch}`)
  console.log(`   Commit: ${submission1.sha.slice(0, 7)}\n`)

  await coordinator.registerSubmission({
    prNumber: 124,
    branch: 'feature-payment',
    sha: 'def789abc012',
    author: 'agent-dev-02',
  })
  console.log(`✅ Agent agent-dev-02 提交 PR #124\n`)

  // 5. 启动协调器
  console.log('═══════════════════════════════════════════════════════════════')
  console.log('🔍 启动协调器监控')
  console.log('═══════════════════════════════════════════════════════════════\n')

  coordinator.start(10000) // 每10秒检查一次

  // 6. 模拟协调器工作流程
  console.log('协调器开始监控所有提交...\n')

  // 模拟状态变化
  setTimeout(() => {
    console.log('📊 协调器状态报告:')
    const status = coordinator.getStatus()
    console.log(`   总提交: ${status.total}`)
    console.log(`   CI运行中: ${status.ciRunning}`)
    console.log(`   修复中: ${status.fixing}`)
    console.log(`   已通过: ${status.passed}`)
    console.log(`   失败: ${status.ciFailed}\n`)
  }, 2000)

  // 7. 查看某个 agent 的所有提交
  setTimeout(() => {
    console.log('═══════════════════════════════════════════════════════════════')
    console.log('👤 Agent agent-dev-01 的提交记录')
    console.log('═══════════════════════════════════════════════════════════════\n')

    const agentSubs = coordinator.getSubmissionsByAuthor('agent-dev-01')
    for (const sub of agentSubs) {
      console.log(`   PR #${sub.prNumber}: ${sub.status}`)
      console.log(`   失败次数: ${sub.failures.length}`)
      console.log(`   修复尝试: ${sub.fixAttempts}`)
      if (sub.assignedFixer) {
        console.log(`   当前修复者: ${sub.assignedFixer}`)
      }
      console.log('')
    }
  }, 3000)

  // 8. 演示失败和修复流程
  setTimeout(() => {
    console.log('═══════════════════════════════════════════════════════════════')
    console.log('🔧 模拟失败和修复流程')
    console.log('═══════════════════════════════════════════════════════════════\n')

    console.log('场景1: PR #123 ESLint 失败')
    console.log('  1. 协调器检测到 CI 失败')
    console.log('  2. 分析失败原因: ESLint 错误')
    console.log('  3. 分配修复任务给原始作者 agent-dev-01')
    console.log('  4. agent-dev-01 执行: npm run lint:fix')
    console.log('  5. 重新提交，等待 CI 结果\n')

    console.log('场景2: PR #124 测试失败 + agent-dev-02 忙碌')
    console.log('  1. 协调器检测到测试失败')
    console.log('  2. 原始作者 agent-dev-02 正忙 (执行其他任务)')
    console.log('  3. 协调器分配给其他可用 agent (agent-dev-01 或 agent-senior-01)')
    console.log('  4. 新 agent 分析测试失败原因')
    console.log('  5. 如果无法自动修复，通知原始作者人工处理\n')
  }, 4000)

  // 9. 停止协调器
  setTimeout(() => {
    console.log('═══════════════════════════════════════════════════════════════')
    console.log('✅ Demo 完成')
    console.log('═══════════════════════════════════════════════════════════════\n')

    coordinator.stop()
    console.log('协调器已停止')
    console.log('\n关键能力:')
    console.log('  • 统一监控所有代码提交状态')
    console.log('  • 自动收集 CI/检视失败原因')
    console.log('  • 智能分配修复任务（优先原作者，否则调度给其他agent）')
    console.log('  • 跟踪修复进度，支持多次重试')
    console.log('  • 处理 agent 崩溃/失联的恢复')
    process.exit(0)
  }, 6000)
}

main().catch((err) => {
  console.error('错误:', err)
  process.exit(1)
})
