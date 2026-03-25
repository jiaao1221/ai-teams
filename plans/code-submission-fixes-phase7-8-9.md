# Agent-Driven Code Submission System - 修复与完善计划

## 背景

当前系统已完成核心模块的 TDD 实现（140 个测试通过），但存在关键的生产环境问题，主要集中在：
1. **Git 操作不完整** - 只有 API 层，没有本地 git 命令执行
2. **Worktree 隔离不足** - 内存管理，没有真正创建隔离工作区
3. **缺少并发控制** - 无文件锁，Agent 间可能冲突

本计划分三个阶段解决这些问题。

---

## Phase 7: P0 关键修复（生产阻塞问题）

### 7.1 Git Worktree 真正隔离

**问题**: `WorktreeManager` 只在内存中管理，没有执行 `git worktree add`

**目标**: 实现真正的文件系统隔离

#### 7.1.1 WorktreeManager 重构
```typescript
export class GitWorktreeManager {
  async createWorktree(agentId: string, branch: string, baseRef: string): Promise<Worktree> {
    // 1. 执行真实 git 命令
    await exec(`git worktree add -b ${branch} ${worktreePath} ${baseRef}`)

    // 2. 配置 worktree（设置用户、远程等）
    await this.configureWorktree(worktreePath, agentId)

    // 3. 返回 worktree 信息
    return { id, agentId, path: worktreePath, branch, isClean: true }
  }

  async removeWorktree(worktreeId: string): Promise<void> {
    // 执行: git worktree remove --force ${path}
    await exec(`git worktree remove --force ${path}`)
    this.worktrees.delete(worktreeId)
  }

  async syncFromMain(worktreePath: string): Promise<void> {
    // 在 worktree 中执行 rebase
    await exec(`git -C ${worktreePath} fetch origin`)
    await exec(`git -C ${worktreePath} rebase origin/main`)
  }
}
```

#### 7.1.2 测试要点
- 创建 worktree 后验证目录存在
- 验证分支正确检出
- 验证删除后目录清理
- 测试并发创建多个 worktree

---

### 7.2 本地 Git 操作层

**问题**: 只有 GitHub API，缺少本地 `git add/commit/push`

**目标**: 完整的本地 git 工作流

#### 7.2.1 GitCommandRunner 实现
```typescript
export class GitCommandRunner {
  constructor(private cwd: string) {}

  async add(files: string[]): Promise<void> {
    await this.exec(`git add ${files.join(' ')}`)
  }

  async commit(message: string, options?: { author?: string }): Promise<string> {
    // 返回 commit sha
    const { stdout } = await this.exec(`git commit -m "${message}" --author="${options?.author || 'AI Agent'}"`)
    return this.parseCommitSha(stdout)
  }

  async push(remote: string = 'origin', branch: string): Promise<void> {
    await this.exec(`git push ${remote} ${branch}`)
  }

  async fetch(remote: string = 'origin'): Promise<void> {
    await this.exec(`git fetch ${remote} --prune`)
  }

  async rebase(target: string): Promise<RebaseResult> {
    try {
      await this.exec(`git rebase ${target}`)
      return { success: true }
    } catch (error) {
      // 检查是否有冲突
      const hasConflicts = await this.hasConflicts()
      return { success: false, hasConflicts, error }
    }
  }

  async hasConflicts(): Promise<boolean> {
    const { stdout } = await this.exec('git diff --name-only --diff-filter=U')
    return stdout.trim().length > 0
  }

  async getUncommittedChanges(): Promise<{
    staged: string[]
    unstaged: string[]
    untracked: string[]
  }> {
    // git status --porcelain 解析
  }

  private async exec(cmd: string): Promise<{ stdout: string; stderr: string }> {
    return execAsync(cmd, { cwd: this.cwd })
  }
}
```

#### 7.2.2 GitHubProvider 补充本地操作
```typescript
export class GitHubProvider implements GitProvider {
  // 现有 API 操作...

  // 新增本地操作
  async commitAndPush(
    worktreePath: string,
    files: string[],
    message: string,
    branch: string
  ): Promise<string> {
    const git = new GitCommandRunner(worktreePath)
    await git.add(files)
    const sha = await git.commit(message, { author: 'AI Agent' })
    await git.push('origin', branch)
    return sha
  }
}
```

#### 7.2.3 测试要点
- 所有 git 命令的正确性
- 冲突检测准确性
- 错误处理（如未初始化仓库）
- 并发执行安全性

---

### 7.3 文件锁机制（并发控制）

**问题**: 多个 Agent 可能同时修改同一文件

**目标**: 防止冲突的前置保护

#### 7.3.1 FileLockManager 实现
```typescript
interface FileLock {
  filePath: string
  agentId: string
  taskId: string
  acquiredAt: Date
  expiresAt: Date  // 自动过期防止死锁
}

export class FileLockManager {
  private locks: Map<string, FileLock> = new Map()
  private db: Database  // 持久化锁，支持跨进程

  async acquireLock(
    filePath: string,
    agentId: string,
    taskId: string,
    ttlMs: number = 300000  // 默认5分钟
  ): Promise<{ success: boolean; lock?: FileLock; conflict?: FileLock }> {
    // 1. 检查是否已被锁定
    const existing = await this.getLock(filePath)
    if (existing && existing.expiresAt > new Date()) {
      return { success: false, conflict: existing }
    }

    // 2. 清理过期锁
    if (existing) {
      await this.releaseLock(filePath)
    }

    // 3. 创建新锁
    const lock: FileLock = {
      filePath,
      agentId,
      taskId,
      acquiredAt: new Date(),
      expiresAt: new Date(Date.now() + ttlMs),
    }

    await this.saveLock(lock)
    return { success: true, lock }
  }

  async releaseLock(filePath: string, agentId?: string): Promise<boolean> {
    const lock = await this.getLock(filePath)
    if (!lock) return false

    // 可选：验证释放者身份
    if (agentId && lock.agentId !== agentId) {
      throw new Error(`Agent ${agentId} cannot release lock held by ${lock.agentId}`)
    }

    await this.deleteLock(filePath)
    return true
  }

  async batchAcquireLocks(
    filePaths: string[],
    agentId: string,
    taskId: string
  ): Promise<{
    success: boolean;
    acquired: string[];
    failed: Array<{ path: string; reason: string }>
  }> {
    // 原子性批量获取，要么全成功，要么全失败
    const results = await Promise.all(
      filePaths.map(async (path) => ({
        path,
        result: await this.acquireLock(path, agentId, taskId),
      }))
    )

    const failed = results.filter((r) => !r.result.success)
    if (failed.length > 0) {
      // 回滚已获取的锁
      const acquired = results.filter((r) => r.result.success).map((r) => r.path)
      await Promise.all(acquired.map((path) => this.releaseLock(path, agentId)))

      return {
        success: false,
        acquired: [],
        failed: failed.map((f) => ({
          path: f.path,
          reason: f.result.conflict ? 'already_locked' : 'unknown'
        })),
      }
    }

    return {
      success: true,
      acquired: filePaths,
      failed: [],
    }
  }

  // 数据库操作
  private async saveLock(lock: FileLock): Promise<void>
  private async getLock(filePath: string): Promise<FileLock | null>
  private async deleteLock(filePath: string): Promise<void>
}
```

#### 7.3.2 数据库表
```sql
CREATE TABLE file_locks (
  file_path TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  acquired_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX idx_file_locks_expires ON file_locks(expires_at);
CREATE INDEX idx_file_locks_agent ON file_locks(agent_id);
```

#### 7.3.3 与 WorktreeManager 集成
```typescript
export class ParallelTaskExecutor {
  constructor(
    private worktreeManager: GitWorktreeManager,
    private lockManager: FileLockManager,
  ) {}

  async executeTask(task: ParallelTask): Promise<TaskResult> {
    // 1. 尝试获取文件锁
    const lockResult = await this.lockManager.batchAcquireLocks(
      task.files,
      task.agentId,
      task.id,
    )

    if (!lockResult.success) {
      return {
        success: false,
        error: 'Failed to acquire locks',
        conflicts: lockResult.failed,
      }
    }

    try {
      // 2. 创建 worktree
      const worktree = await this.worktreeManager.createWorktree(
        task.agentId,
        `task-${task.id}`,
        'main',
      )

      // 3. 执行任务（Agent 修改代码）
      await this.runAgentInWorktree(task, worktree)

      // 4. 提交并推送
      const sha = await this.commitChanges(worktree, task)

      return { success: true, commitSha: sha }
    } finally {
      // 5. 清理：释放锁、移除 worktree
      await this.lockManager.batchReleaseLocks(task.files, task.agentId)
      await this.worktreeManager.removeWorktree(worktree.id)
    }
  }
}
```

#### 7.3.4 测试要点
- 单文件锁定/释放
- 批量锁定原子性
- 锁过期自动清理
- 死锁检测和恢复

---

### 7.4 Phase 7 实施顺序

```
Week 1:
  Day 1-2: GitCommandRunner + 测试
  Day 3-4: GitWorktreeManager 重构 + 测试
  Day 5: FileLockManager + 数据库表

Week 2:
  Day 1-2: ParallelTaskExecutor 集成
  Day 3-4: 端到端测试
  Day 5: 文档和示例
```

---

## Phase 8: P1 高优先级功能

### 8.1 GitHub Webhook 接收端点

**问题**: 当前是轮询 CI 状态，低效且延迟高

**目标**: 事件驱动架构

```typescript
// app/api/webhooks/github/route.ts
export async function POST(req: Request) {
  const payload = await req.json()
  const signature = req.headers.get('x-hub-signature-256')
  const event = req.headers.get('x-github-event')

  // 验证签名
  if (!verifyWebhookSignature(payload, signature, WEBHOOK_SECRET)) {
    return new Response('Unauthorized', { status: 401 })
  }

  // 分发事件
  switch (event) {
    case 'check_run':
      await handleCheckRunEvent(payload)
      break
    case 'pull_request':
      await handlePullRequestEvent(payload)
      break
    case 'pull_request_review':
      await handleReviewEvent(payload)
      break
  }

  return new Response('OK')
}
```

**需要处理的事件**:
- `check_run.completed` - CI 完成，触发 auto-fix
- `pull_request.opened/synchronize` - PR 更新
- `pull_request_review.submitted` - 审批提交
- `pull_request.closed` - PR 合并或关闭

### 8.2 Agent 沙箱执行环境

**问题**: `executeFix()` 没有安全的执行环境

**目标**: 隔离的 Agent 执行沙箱

```typescript
export interface AgentSandbox {
  // 在隔离环境中执行修复命令
  executeFix(
    worktreePath: string,
    strategy: FixStrategy,
  ): Promise<FixResult>

  // 限制资源使用
  setResourceLimits(limits: {
    maxMemoryMB: number
    maxCpuPercent: number
    timeoutMs: number
  }): void

  // 安全扫描命令
  validateCommand(command: string): boolean
}

// 实现选项：
// 1. Docker 容器（推荐用于生产）
export class DockerSandbox implements AgentSandbox {
  async executeFix(worktreePath: string, strategy: FixStrategy): Promise<FixResult> {
    // docker run --rm -v ${worktreePath}:/workspace ...
  }
}

// 2. Firecracker MicroVM（AWS Lambda 风格）
export class FirecrackerSandbox implements AgentSandbox {}

// 3. Node.js vm2 / isolated-vm（轻量但安全性较低）
export class NodeSandbox implements AgentSandbox {}
```

### 8.3 智能冲突解决策略

**问题**: 当前冲突解决过于简化

**目标**: 分层处理策略

```typescript
export class SmartConflictResolver {
  async resolve(conflict: Conflict): Promise<ResolutionResult> {
    // 策略 1: 自动合并（行级不重叠）
    if (await this.canAutoMerge(conflict)) {
      return this.autoMerge(conflict)
    }

    // 策略 2: Agent 协商
    if (await this.canAgentNegotiate(conflict)) {
      return this.agentNegotiation(conflict)
    }

    // 策略 3: 基于语义分析
    if (await this.canSemanticMerge(conflict)) {
      return this.semanticMerge(conflict)
    }

    // 策略 4: 转人工
    return this.escalateToHuman(conflict)
  }

  private async agentNegotiation(conflict: Conflict): Promise<ResolutionResult> {
    // 让两个 Agent 讨论解决方案
    const negotiator = new AgentNegotiator()

    const solution = await negotiator.negotiate({
      agentA: conflict.agents[0],
      agentB: conflict.agents[1],
      file: conflict.file,
      context: await this.generateConflictContext(conflict),
    })

    return this.applySolution(solution)
  }
}
```

---

## Phase 9: P2 增强功能

### 9.1 Agent 健康检查

```typescript
export class AgentHealthMonitor {
  private heartbeats: Map<string, Date> = new Map()

  startMonitoring(agentId: string): void {
    // 期望每 30 秒收到心跳
    setInterval(() => {
      const lastHeartbeat = this.heartbeats.get(agentId)
      if (!lastHeartbeat || Date.now() - lastHeartbeat.getTime() > 60000) {
        this.handleUnhealthyAgent(agentId)
      }
    }, 30000)
  }

  private async handleUnhealthyAgent(agentId: string): Promise<void> {
    // 1. 标记 Agent 为离线
    await this.agentRepo.updateStatus(agentId, 'offline')

    // 2. 释放其持有的所有锁
    await this.lockManager.releaseAllByAgent(agentId)

    // 3. 将其任务重新分配
    const tasks = await this.taskRepo.findByAgent(agentId)
    for (const task of tasks) {
      await this.taskQueue.requeue(task.id)
    }
  }
}
```

### 9.2 监控指标收集

```typescript
export class SubmissionMetrics {
  // PR 指标
  recordPRCreated(pr: PullRequest): void
  recordPRMerged(pr: PullRequest, durationMs: number): void

  // Agent 指标
  recordTaskCompleted(agentId: string, durationMs: number, success: boolean): void
  recordFixAttempt(agentId: string, strategy: string, success: boolean): void

  // 冲突指标
  recordConflictDetected(file: string, agents: string[]): void
  recordConflictResolved(strategy: string, durationMs: number): void

  // 导出 Prometheus 格式
  getMetrics(): string
}
```

### 9.3 安全配置管理

```typescript
export class SecureConfig {
  // GitHub Token 加密存储
  async storeProviderToken(providerId: string, token: string): Promise<void> {
    const encrypted = await this.encrypt(token)
    await this.db.insert({ providerId, token: encrypted })
  }

  // 最小权限原则：Agent 只能访问指定目录
  async getAgentPermissions(agentId: string): Promise<{
    allowedPaths: string[]
    allowedCommands: string[]
    maxFileSize: number
    maxFilesPerCommit: number
  }>
}
```

---

## 优先级总结

| 阶段 | 功能 | 阻塞生产？ | 预计工期 |
|------|------|-----------|---------|
| **7.1** | Git Worktree 真正隔离 | ✅ 是 | 3天 |
| **7.2** | 本地 Git 操作层 | ✅ 是 | 3天 |
| **7.3** | 文件锁机制 | ✅ 是 | 3天 |
| **8.1** | Webhook 接收 | ❌ 否 | 2天 |
| **8.2** | Agent 沙箱 | ⚠️ 建议 | 5天 |
| **8.3** | 智能冲突解决 | ❌ 否 | 5天 |
| **9.x** | 监控/安全/健康 | ❌ 否 | 7天 |

**建议**: 先完成 Phase 7（约 2 周），系统即可投入生产使用。

---

## 下一步行动

1. **确认优先级** - 是否需要调整 Phase 7/8/9 的内容？
2. **选择 Phase 7 开始 TDD 实现**
3. **是否需要先创建 GitCommandRunner 的测试？**

是否需要我立即开始 **Phase 7.1 Git Worktree 重构** 的 TDD 实现？
