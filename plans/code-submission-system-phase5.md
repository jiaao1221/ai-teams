# Agent-Driven Code Submission System - Phase 5 实施计划

## 背景

前四个阶段已完成核心模块的TDD实现：
- ✅ Phase 1: Pre-commit Hooks (15 tests)
- ✅ Phase 2: Agent Auto-Fix (15 tests)
- ✅ Phase 3: Parallel Development (20 tests)
- ✅ Phase 4: Approval & Rollback (20 tests)

**总计: 70 tests passing**

现在需要实现三个关键组件来使整个系统可生产化。

---

## 方向一：Submission Coordinator（协调器Agent）

### 问题
目前的模块是独立的，缺少一个中央协调器来串联整个代码提交流程：
- 谁负责监控待处理的 PR？
- CI失败后如何触发Auto-Fix？
- 多个Agent如何协作修复？

### 目标
创建一个协调器Agent，作为代码提交系统的"大脑"。

### 核心职责

```
┌─────────────────────────────────────────────────────────────┐
│                    SubmissionCoordinator                    │
├─────────────────────────────────────────────────────────────┤
│  1. Monitor    → 轮询 PR 状态（待审批、CI失败、需合并）        │
│  2. Analyze    → 分析失败原因（lint? test? conflict?）       │
│  3. Dispatch   → 派发修复任务给合适的Agent                   │
│  4. Track      → 跟踪修复进度，防止无限循环                    │
│  5. Escalate   → 超过重试次数或复杂问题转人工                  │
└─────────────────────────────────────────────────────────────┘
```

### 关键组件

#### 1.1 PRStateMachine（PR状态机）
```typescript
// PR 生命周期状态
type PRState =
  | 'pending_checks'      // 等待CI检查
  | 'pre_commit_failed'   // 预提交钩子失败
  | 'ci_failed'          // CI失败
  | 'auto_fixing'        // Agent正在修复
  | 'needs_approval'     // 需要人工审批
  | 'approved'           // 已批准
  | 'ready_to_merge'     // 准备合并
  | 'merged'             // 已合并
  | 'rolled_back'        // 已回滚
```

#### 1.2 TaskDispatcher（任务分发器）
- 根据失败类型选择合适的Agent
- 考虑Agent的专业领域和当前负载
- 支持并行修复任务（不冲突的文件）

#### 1.3 FixOrchestrator（修复编排器）
- 管理修复重试计数
- 决定是否继续自动修复或转人工
- 聚合多个Agent的修复结果

### 数据库表设计
```sql
-- coordinator_tasks 表
CREATE TABLE coordinator_tasks (
  id TEXT PRIMARY KEY,
  pr_id INTEGER NOT NULL,
  state TEXT NOT NULL,
  failure_type TEXT,
  assigned_agent_id TEXT,
  retry_count INTEGER DEFAULT 0,
  max_retries INTEGER DEFAULT 3,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  resolved_at DATETIME,
  FOREIGN KEY (pr_id) REFERENCES pull_requests(id)
);

-- coordinator_events 表（用于审计）
CREATE TABLE coordinator_events (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload JSON,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (task_id) REFERENCES coordinator_tasks(id)
);
```

### 实施步骤
1. **TDD**: 写 Coordinator 测试（状态转换、任务分发、重试逻辑）
2. 实现 PRStateMachine 状态机
3. 实现 TaskDispatcher 任务分发
4. 实现轮询循环（EventLoop）
5. 集成测试：与已有模块联动

---

## 方向二：GitHub/GitLab 集成

### 问题
目前所有 `exec` 都是 mock 的，需要真实的版本控制平台集成。

### 目标
创建与 GitHub/GitLab API 的完整集成，支持：
- PR 的创建、更新、合并
- CI 状态监听
- Webhook 处理
- 认证管理

### 架构设计

```
┌──────────────────────────────────────────────────────────────┐
│                    GitProvider (抽象接口)                     │
├──────────────────────────────────────────────────────────────┤
│  ┌─────────────────┐    ┌─────────────────┐                  │
│  │  GitHubProvider │    │  GitLabProvider │                  │
│  └─────────────────┘    └─────────────────┘                  │
└──────────────────────────────────────────────────────────────┘
```

### 核心接口

```typescript
interface GitProvider {
  // PR 操作
  createPR(params: CreatePRParams): Promise<PRInfo>
  getPR(prNumber: number): Promise<PRInfo>
  updatePR(prNumber: number, updates: PRUpdates): Promise<PRInfo>
  mergePR(prNumber: number, options: MergeOptions): Promise<void>

  // 分支操作
  createBranch(name: string, base: string): Promise<void>
  deleteBranch(name: string): Promise<void>

  // CI 检查
  getCIChecks(prNumber: number): Promise<CICheck[]>

  // Webhook 处理
  parseWebhookEvent(payload: unknown, signature: string): Promise<WebhookEvent>
}

interface CreatePRParams {
  title: string
  body: string
  head: string        // 源分支
  base: string        // 目标分支
  draft?: boolean
}

interface PRInfo {
  number: number
  state: 'open' | 'closed' | 'merged'
  title: string
  body: string
  head: { ref: string; sha: string }
  base: { ref: string; sha: string }
  mergeable: boolean
  mergeable_state: string
  checks: CICheck[]
}
```

### 关键组件

#### 2.1 GitHubProvider
使用 `@octokit/rest` 库：
```typescript
import { Octokit } from '@octokit/rest'

export class GitHubProvider implements GitProvider {
  private octokit: Octokit
  private owner: string
  private repo: string

  constructor(token: string, owner: string, repo: string) {
    this.octokit = new Octokit({ auth: token })
    this.owner = owner
    this.repo = repo
  }

  async createPR(params: CreatePRParams): Promise<PRInfo> {
    const { data } = await this.octokit.rest.pulls.create({
      owner: this.owner,
      repo: this.repo,
      title: params.title,
      body: params.body,
      head: params.head,
      base: params.base,
      draft: params.draft,
    })
    return this.mapPRResponse(data)
  }

  async getCIChecks(prNumber: number): Promise<CICheck[]> {
    const { data } = await this.octokit.rest.checks.listForRef({
      owner: this.owner,
      repo: this.repo,
      ref: `pull/${prNumber}/head`,
    })
    return data.check_runs.map(this.mapCheckRun)
  }
}
```

#### 2.2 WebhookHandler
处理 GitHub Webhook 事件：
```typescript
export class WebhookHandler {
  constructor(
    private coordinator: SubmissionCoordinator,
    private secret: string
  ) {}

  async handleEvent(payload: unknown, signature: string): Promise<void> {
    const event = this.verifyAndParse(payload, signature)

    switch (event.type) {
      case 'pull_request':
        await this.handlePREvent(event.payload)
        break
      case 'check_run':
        await this.handleCheckRunEvent(event.payload)
        break
      case 'pull_request_review':
        await this.handleReviewEvent(event.payload)
        break
    }
  }

  private async handleCheckRunEvent(payload: CheckRunEvent): Promise<void> {
    if (payload.check_run.conclusion === 'failure') {
      await this.coordinator.onCIFailed({
        prNumber: payload.check_run.pull_requests[0]?.number,
        checkName: payload.check_run.name,
        output: payload.check_run.output,
      })
    }
  }
}
```

#### 2.3 认证管理
```typescript
export class GitCredentialManager {
  // 支持多种认证方式
  async getToken(options: {
    type: 'github_app' | 'personal_token' | 'oauth'
    installationId?: number
  }): Promise<string>

  // Token 缓存和刷新
  private tokenCache: Map<string, { token: string; expiresAt: Date }>
}
```

### 数据库表设计
```sql
-- git_providers 表（配置多个代码托管平台）
CREATE TABLE git_providers (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('github', 'gitlab')),
  name TEXT NOT NULL,
  api_base_url TEXT,
  webhook_secret TEXT,
  auth_config JSON NOT NULL,  -- 加密存储的认证信息
  is_active BOOLEAN DEFAULT true,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- pull_requests 表
CREATE TABLE pull_requests (
  id TEXT PRIMARY KEY,
  provider_id TEXT NOT NULL,
  pr_number INTEGER NOT NULL,
  title TEXT NOT NULL,
  branch TEXT NOT NULL,
  base_branch TEXT NOT NULL,
  author TEXT NOT NULL,
  state TEXT NOT NULL,
  mergeable BOOLEAN,
  head_sha TEXT NOT NULL,
  metadata JSON,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (provider_id) REFERENCES git_providers(id),
  UNIQUE(provider_id, pr_number)
);

-- ci_checks 表（缓存CI状态）
CREATE TABLE ci_checks (
  id TEXT PRIMARY KEY,
  pr_id TEXT NOT NULL,
  check_name TEXT NOT NULL,
  status TEXT NOT NULL,  -- queued, in_progress, completed
  conclusion TEXT,       -- success, failure, neutral, cancelled, timed_out
  output TEXT,
  started_at DATETIME,
  completed_at DATETIME,
  FOREIGN KEY (pr_id) REFERENCES pull_requests(id)
);
```

### 实施步骤
1. **TDD**: 写 GitProvider 测试（使用 MSW mock API）
2. 实现 GitHubProvider
3. 实现 GitLabProvider（可选，第二阶段）
4. 实现 WebhookHandler
5. 实现 CredentialManager
6. 集成测试：端到端 PR 流程

---

## 方向三：持久化存储

### 问题
目前所有状态都在内存中（Map），重启后丢失。

### 目标
设计完整的数据库 Schema，支持：
- PR 状态持久化
- 审批历史记录
- CI 失败追踪
- Agent 修复成功率分析

### 数据库 Schema 设计

```mermaid
erDiagram
    projects ||--o{ pull_requests : has
    projects ||--o{ agents : owns
    pull_requests ||--o{ pr_approvals : has
    pull_requests ||--o{ ci_failures : generates
    pull_requests ||--o{ coordinator_tasks : managed_by
    pull_requests ||--o{ pr_changes : contains
    agents ||--o{ agent_activities : logs
    ci_failures ||--o{ fix_attempts : has
```

### 表结构

#### 3.1 核心表
```sql
-- projects 项目表
CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  git_provider_id TEXT,
  repository_url TEXT NOT NULL,
  default_branch TEXT DEFAULT 'main',
  config JSON,  -- 项目特定配置（如门禁规则）
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (git_provider_id) REFERENCES git_providers(id)
);

-- agents Agent表
CREATE TABLE agents (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('implementer', 'reviewer', 'fixer', 'coordinator')),
  capabilities JSON,  -- ["typescript", "react", "testing"]
  status TEXT DEFAULT 'idle',
  current_task_id TEXT,
  worktree_path TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id)
);
```

#### 3.2 PR相关表
```sql
-- pull_requests（扩展）
CREATE TABLE pull_requests (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  pr_number INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  branch TEXT NOT NULL,
  base_branch TEXT NOT NULL,
  author_agent_id TEXT,
  status TEXT NOT NULL CHECK (status IN (
    'draft',
    'awaiting_checks',
    'checks_failed',
    'awaiting_review',
    'changes_requested',
    'approved',
    'merging',
    'merged',
    'closed',
    'rolled_back'
  )),
  risk_level TEXT CHECK (risk_level IN ('low', 'medium', 'high', 'critical')),
  head_sha TEXT NOT NULL,
  base_sha TEXT NOT NULL,
  merge_commit_sha TEXT,
  required_approvals INTEGER DEFAULT 1,
  current_approvals INTEGER DEFAULT 0,
  is_draft BOOLEAN DEFAULT false,
  metadata JSON,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  merged_at DATETIME,
  closed_at DATETIME,
  FOREIGN KEY (project_id) REFERENCES projects(id),
  FOREIGN KEY (author_agent_id) REFERENCES agents(id),
  FOREIGN KEY (provider_id) REFERENCES git_providers(id)
);

-- pr_changes PR变更文件
CREATE TABLE pr_changes (
  id TEXT PRIMARY KEY,
  pr_id TEXT NOT NULL,
  file_path TEXT NOT NULL,
  change_type TEXT NOT NULL CHECK (change_type IN ('added', 'modified', 'deleted')),
  additions INTEGER DEFAULT 0,
  deletions INTEGER DEFAULT 0,
  patch TEXT,
  FOREIGN KEY (pr_id) REFERENCES pull_requests(id)
);

-- pr_approvals 审批记录
CREATE TABLE pr_approvals (
  id TEXT PRIMARY KEY,
  pr_id TEXT NOT NULL,
  reviewer TEXT NOT NULL,  -- 可以是agent或人工
  reviewer_type TEXT CHECK (reviewer_type IN ('agent', 'human')),
  action TEXT NOT NULL CHECK (action IN ('approved', 'rejected', 'bypassed')),
  comment TEXT,
  bypass_reason TEXT,
  incident_id TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (pr_id) REFERENCES pull_requests(id)
);
```

#### 3.3 CI和修复相关表
```sql
-- ci_failures CI失败记录
CREATE TABLE ci_failures (
  id TEXT PRIMARY KEY,
  pr_id TEXT NOT NULL,
  check_name TEXT NOT NULL,
  check_type TEXT NOT NULL CHECK (check_type IN ('lint', 'format', 'type', 'build', 'test', 'security', 'other')),
  status TEXT NOT NULL,
  message TEXT NOT NULL,
  raw_output TEXT,
  fixable_type TEXT CHECK (fixable_type IN ('auto', 'manual', 'unknown')),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  resolved_at DATETIME,
  FOREIGN KEY (pr_id) REFERENCES pull_requests(id)
);

-- fix_attempts 修复尝试记录
CREATE TABLE fix_attempts (
  id TEXT PRIMARY KEY,
  failure_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  attempt_number INTEGER NOT NULL,
  strategy_type TEXT NOT NULL,  -- lint, format, type, build, etc.
  commands_executed JSON,       -- ["npm run lint:fix", "npm test"]
  files_changed JSON,           -- ["src/a.ts", "src/b.ts"]
  success BOOLEAN NOT NULL,
  error_message TEXT,
  commit_sha TEXT,
  started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME,
  FOREIGN KEY (failure_id) REFERENCES ci_failures(id),
  FOREIGN KEY (agent_id) REFERENCES agents(id)
);

-- agent_activities Agent活动日志
CREATE TABLE agent_activities (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  activity_type TEXT NOT NULL CHECK (activity_type IN (
    'task_assigned',
    'task_started',
    'task_completed',
    'task_failed',
    'pr_created',
    'pr_updated',
    'fix_applied',
    'conflict_detected',
    'escalated_to_human'
  )),
  pr_id TEXT,
  task_id TEXT,
  details JSON,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (agent_id) REFERENCES agents(id),
  FOREIGN KEY (pr_id) REFERENCES pull_requests(id)
);
```

### Repository 层设计
```typescript
// 每个表对应一个 Repository 类
export class PullRequestRepository {
  constructor(private db: Database) {}

  async create(pr: CreatePRInput): Promise<PullRequest>
  async findById(id: string): Promise<PullRequest | null>
  async findByNumber(projectId: string, number: number): Promise<PullRequest | null>
  async updateStatus(id: string, status: PRStatus): Promise<void>
  async listByStatus(projectId: string, status: PRStatus[]): Promise<PullRequest[]>
  async listNeedingAttention(projectId: string): Promise<PullRequest[]> // 需要协调器处理的
}

export class CIFailureRepository {
  async create(failure: CreateCIFailureInput): Promise<CIFailure>
  async findUnresolved(prId: string): Promise<CIFailure[]>
  async markResolved(id: string): Promise<void>
  async getFailureStats(projectId: string, since: Date): Promise<FailureStats>
}

export class FixAttemptRepository {
  async create(attempt: CreateFixAttemptInput): Promise<FixAttempt>
  async listByFailure(failureId: string): Promise<FixAttempt[]>
  async getSuccessRate(agentId: string): Promise<number>
  async getMostEffectiveStrategies(): Promise<StrategyStats[]>
}
```

### 实施步骤
1. **TDD**: 写 Repository 测试（使用内存 SQLite）
2. 创建 Drizzle Schema 定义
3. 生成并执行迁移
4. 实现所有 Repository 类
5. 将现有内存实现迁移到数据库

---

## 优先级建议

| 优先级 | 方向 | 原因 | 预计工作量 |
|--------|------|------|------------|
| P0 | **持久化存储** | 其他两个方向都依赖它 | 2天 |
| P1 | **GitHub集成** | 使系统能实际操作PR | 2天 |
| P2 | **Submission Coordinator** | 整合所有模块的核心 | 3天 |

### 推荐实施顺序
```
持久化存储 → GitHub集成 → Submission Coordinator
     ↓            ↓              ↓
   数据库        API调用        整合测试
   Schema        Webhook        完整流程
```

---

## 下一步行动

1. **确认优先级** - 是否需要调整上述顺序？
2. **选择第一个方向** - 建议从持久化存储开始
3. **TDD实现** - 按照Red-Green-Refactor循环

是否需要我立即开始实施？或者需要调整计划内容？
