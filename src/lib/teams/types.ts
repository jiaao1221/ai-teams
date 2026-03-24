// Teams 并行开发系统类型定义

export type TaskStatus = 'pending' | 'running' | 'reviewing' | 'completed' | 'failed'
export type AgentType = 'developer' | 'reviewer'
export type AgentStatus = 'idle' | 'busy' | 'offline'

export type Complexity = 'S' | 'M' | 'L' | 'XL'

export interface DevTask {
  id: string
  title: string
  description: string
  targetFiles: string[]
  dependencies: string[]
  requiredCapabilities: string[]
  priority: number
  estimatedComplexity: Complexity
  maxRetries: number

  status: TaskStatus
  assignedAgent?: string
  currentAttempt: number

  // 执行记录
  attempts: Attempt[]
  createdAt: Date
  completedAt?: Date
}

export interface AgentConfig {
  id: string
  type: AgentType
  capabilities: string[]
  maxConcurrentTasks: number
  status?: AgentStatus
}

export interface AgentState extends AgentConfig {
  status: AgentStatus
  currentTasks: string[] // task ids
}

export interface Attempt {
  agentId: string
  startedAt: Date
  completedAt?: Date
  outcome: 'success' | 'review_rejected' | 'test_failed' | 'error'
  errorMessage?: string
  changedFiles?: string[]
  reviewResult?: ReviewResult
}

export interface ReviewResult {
  passed: boolean
  checks: {
    eslint: CheckResult
    typescript: CheckResult
    tests: CheckResult
    complexity: CheckResult
    security: CheckResult
  }
  comments: ReviewComment[]
  summary: string
}

export interface CheckResult {
  passed: boolean
  message?: string
}

export interface ReviewComment {
  file: string
  line: number
  severity: 'info' | 'warning' | 'error'
  message: string
  rule?: string
}

export interface TaskAssignment {
  task: DevTask
  agent: AgentState
}

export interface ScheduleStats {
  total: number
  pending: number
  running: number
  reviewing: number
  completed: number
  failed: number
  progress: number // percentage
}

// 创建任务的工厂函数选项
export interface CreateDevTaskOptions {
  id: string
  title: string
  description?: string
  targetFiles: string[]
  dependencies?: string[]
  requiredCapabilities?: string[]
  priority?: number
  estimatedComplexity?: Complexity
  maxRetries?: number
}
