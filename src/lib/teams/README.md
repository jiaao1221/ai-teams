# Teams 并行开发系统

基于 **Claude Agent SDK + Git Worktree** 的并行软件开发平台。多个 Dev Agent 在隔离的 worktree 中同时独立开发不同功能，Reviewer Agent 进行代码审查，全部通过后才合入。

## 架构概览

```
┌─────────────────────────────────────────────────────────────────┐
│                    Dashboard (Web UI)                           │
├─────────────────────────────────────────────────────────────────┤
│  TeamsOrchestrator                                              │
│  ├─ TeamsScheduler      任务调度与依赖管理                      │
│  ├─ AgentPool           Agent 注册与分配                        │
│  ├─ DashboardStore      状态存储与事件                          │
│  ├─ ReviewerAgent       代码审查                                │
│  └─ WorktreeManager     Git worktree 隔离管理                   │
├─────────────────────────────────────────────────────────────────┤
│  ClaudeDevAgent × N (每个在独立的 worktree 中)                  │
│  ├─ 生成 TDD Prompt                                             │
│  ├─ 调用 Claude Agent SDK (query)                               │
│  ├─ 执行测试 (npm test)                                         │
│  ├─ 类型检查 (npm run build)                                    │
│  └─ 返回结果 → ReviewerAgent 审查 → 合并                        │
└─────────────────────────────────────────────────────────────────┘
```

## 核心组件

### 1. ClaudeDevAgent
真正执行代码开发的 Agent，基于 **Claude Agent SDK**：

1. 在隔离的 Git Worktree 中工作
2. 生成详细的 TDD 开发提示词
3. 调用 `query()` 函数与 Claude Agent 交互
4. 执行测试并返回结果

```typescript
import { ClaudeDevAgent } from '@/lib/teams'

const devAgent = new ClaudeDevAgent(
  {
    id: 'dev-001',
    type: 'developer',
    capabilities: ['typescript', 'react'],
    maxConcurrentTasks: 1,
  },
  '/tmp/worktrees/dev-001'  // worktree 路径
)

// 生成 TDD 提示词
const prompt = devAgent.generatePrompt(task)

// 执行开发（调用 Claude Agent SDK）
const result = await devAgent.executeTask(task)
// result: { success, changedFiles, testPassed, buildPassed }
```

### 2. ReviewerAgent
执行自动化代码审查：

- **ESLint 检查**: console.log, var 使用, 未使用变量
- **TypeScript 检查**: 类型匹配, any 类型使用
- **测试检查**: 测试文件存在性, 测试内容
- **复杂度检查**: 圈复杂度分析
- **安全扫描**: eval, innerHTML, 硬编码密码等

### 3. TeamsOrchestrator
统一编排器，协调所有组件：

```typescript
const orchestrator = new TeamsOrchestrator({
  enableRealAgents: false, // 设为 true 启用真实的 Claude Code Agent
})

// 注册 Agent
orchestrator.registerAgents([
  { id: 'dev-001', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 1 },
  { id: 'dev-002', type: 'developer', capabilities: ['ts'], maxConcurrentTasks: 1 },
  { id: 'rev-001', type: 'reviewer', capabilities: ['review'], maxConcurrentTasks: 3 },
])

// 添加任务
orchestrator.addTask({
  title: '实现用户认证',
  description: '添加登录和注册功能',
  targetFiles: ['src/auth.ts'],
  requiredCapabilities: ['typescript'],
})

// 调度任务（自动分配给合适的 Agent）
await orchestrator.scheduleTasks()
```

## 使用 Claude Agent SDK 进行开发

### 安装依赖

```bash
npm install @anthropic-ai/claude-agent-sdk
```

### 配置 API Key

```bash
export ANTHROPIC_API_KEY=sk-ant-xxx
```

### 启动并行开发

```typescript
import { TeamsOrchestrator } from '@/lib/teams'

// 创建编排器（启用真实 Agent 模式）
const orchestrator = new TeamsOrchestrator({
  enableRealAgents: true,
  worktreeBasePath: '.claude/worktrees/teams'
})

// 注册 Developer Agents
orchestrator.registerAgents([
  { id: 'dev-001', type: 'developer', capabilities: ['typescript', 'react'], maxConcurrentTasks: 1 },
  { id: 'dev-002', type: 'developer', capabilities: ['typescript', 'node'], maxConcurrentTasks: 1 },
])

// 注册 Reviewer Agent
orchestrator.registerAgent({
  id: 'rev-001',
  type: 'reviewer',
  capabilities: ['review'],
  maxConcurrentTasks: 3,
})

// 添加开发任务
orchestrator.addTask({
  title: '实现用户认证',
  description: '添加登录和注册功能',
  targetFiles: ['src/auth.ts', 'src/user.ts'],
  requiredCapabilities: ['typescript'],
  estimatedComplexity: 'M',
})

orchestrator.addTask({
  title: '添加单元测试',
  description: '为 auth 模块添加测试',
  targetFiles: ['tests/auth.test.ts'],
  requiredCapabilities: ['typescript'],
  estimatedComplexity: 'S',
})

// 监听事件
orchestrator.on('taskStatusChanged', ({ taskId, status }) => {
  console.log(`Task ${taskId} is now ${status}`)
})

// 启动调度（自动触发 Agent 执行）
await orchestrator.scheduleTasks()
```

## TDD 开发流程

每个 ClaudeDevAgent 严格遵循 TDD 流程，在隔离的 Git Worktree 中执行：

```
┌─────────────────────────────────────────────────────────────┐
│  Worktree: .claude/worktrees/teams/dev-001                  │
│                                                             │
│  1. 编写失败的测试（红）                                    │
│     $ npm test → ✗ 失败                                     │
│     ↓                                                       │
│  2. 编写最小实现（绿）                                      │
│     $ npm test → ✓ 通过                                     │
│     ↓                                                       │
│  3. 重构代码                                                │
│     $ npm test → ✓ 通过                                     │
│     $ npm run build → ✓ 类型检查通过                        │
│     ↓                                                       │
│  4. 返回结果 → ReviewerAgent 审查 → 合并到主分支            │
└─────────────────────────────────────────────────────────────┘
```

## API 路由

| 路由 | 方法 | 说明 |
|-----|------|------|
| `/api/teams` | GET | 获取整体状态 |
| `/api/teams` | POST | 添加新任务 |
| `/api/teams/tasks` | GET | 获取任务列表 |
| `/api/teams/schedule` | POST | 触发任务调度 |
| `/api/teams/events` | GET | SSE 实时事件流 |

## Dashboard 面板

访问 `/teams` 查看：

- 实时任务统计（总/进行中/审查中/已完成/失败）
- Agent 状态监控
- 开发进度百分比
- 手动调度按钮

## 测试

```bash
# 运行所有 Teams 测试
npx vitest run tests/teams/

# 运行特定测试文件
npx vitest run tests/teams/orchestrator.test.ts
```

共 69 个测试，覆盖：
- 任务调度与依赖管理
- Agent 分配与负载均衡
- 代码审查规则
- Dashboard 状态管理
- 完整工作流

## 扩展计划

### Phase 1: 真实 Agent 集成（当前）
- [x] DevAgent 框架
- [x] ReviewerAgent 实现
- [ ] 接入 Claude Code Agent API
- [ ] 文件系统隔离

### Phase 2: 高级功能
- [ ] Git 工作流集成
- [ ] 冲突检测与解决
- [ ] 智能任务拆分
- [ ] 代码依赖分析

### Phase 3: 优化与监控
- [ ] 性能指标收集
- [ ] Agent 效率分析
- [ ] 自动调参
