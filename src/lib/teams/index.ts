// Teams 并行开发系统 - 主导出

// 类型
export type {
  DevTask,
  AgentConfig,
  AgentState,
  TaskStatus,
  AgentType,
  AgentStatus,
  Complexity,
  Attempt,
  ReviewResult,
  CheckResult,
  ReviewComment,
  TaskAssignment,
  ScheduleStats,
  CreateDevTaskOptions,
} from './types'

// 核心类
export { TeamsScheduler, createDevTask } from './scheduler'
export { AgentPool } from './agent-pool'
export { ReviewerAgent } from './reviewer'
export { DashboardStore } from './dashboard-store'
export { TeamsOrchestrator } from './orchestrator'
export { DevAgent } from './dev-agent'
export { ClaudeDevAgent } from './claude-dev-agent'
export { WorktreeManager } from './worktree-manager'
export type { MergeResult } from './worktree-manager'

// 工具函数
import type { AgentConfig } from './types'

export function createDevAgentConfig(id: string, capabilities: string[]): AgentConfig {
  return {
    id: `dev-${id}`,
    type: 'developer',
    capabilities,
    maxConcurrentTasks: 1,
  }
}

export function createReviewerAgentConfig(id: string): AgentConfig {
  return {
    id: `rev-${id}`,
    type: 'reviewer',
    capabilities: ['review', 'eslint', 'typescript', 'security'],
    maxConcurrentTasks: 3,
  }
}
