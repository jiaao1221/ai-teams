# Teams 并行开发系统 - 使用指南

## 安装

```bash
# 安装依赖（已安装）
npm install @anthropic-ai/claude-agent-sdk

# 设置 API Key
export ANTHROPIC_API_KEY=sk-ant-api03-xxx
```

## 快速开始

### 1. 创建编排器并注册 Agents

```typescript
import { TeamsOrchestrator } from '@/lib/teams'

// 创建编排器
const orchestrator = new TeamsOrchestrator({
  enableRealAgents: true,  // 启用真实的 Claude Agent
  worktreeBasePath: '.claude/worktrees/teams'
})

// 注册 Developer Agents
orchestrator.registerAgents([
  {
    id: 'dev-001',
    type: 'developer',
    capabilities: ['typescript', 'react'],
    maxConcurrentTasks: 1
  },
  {
    id: 'dev-002',
    type: 'developer',
    capabilities: ['typescript', 'node'],
    maxConcurrentTasks: 1
  },
])

// 注册 Reviewer Agent
orchestrator.registerAgent({
  id: 'rev-001',
  type: 'reviewer',
  capabilities: ['review'],
  maxConcurrentTasks: 3,
})
```

### 2. 添加开发任务

```typescript
// 添加任务（自动分配给合适的 Agent）
orchestrator.addTask({
  title: '实现用户认证',
  description: '添加登录和注册功能，包括表单验证',
  targetFiles: ['src/auth/login.ts', 'src/auth/register.ts'],
  requiredCapabilities: ['typescript'],
  estimatedComplexity: 'M',
  priority: 10,
})

orchestrator.addTask({
  id: 'task-api',  // 可选：自定义任务 ID
  title: '添加 API 客户端',
  description: '创建 HTTP 客户端封装',
  targetFiles: ['src/api/client.ts'],
  requiredCapabilities: ['typescript'],
  dependencies: [],  // 依赖其他任务 ID
  estimatedComplexity: 'S',
  maxRetries: 3,
})
```

### 3. 启动并行开发

```typescript
// 监听事件
orchestrator.on('taskAssigned', ({ taskId, agentId }) => {
  console.log(`[${agentId}] 开始开发 ${taskId}`)
})

orchestrator.on('taskStatusChanged', ({ taskId, status }) => {
  console.log(`任务 ${taskId} 状态: ${status}`)
})

orchestrator.on('reviewCompleted', ({ taskId, result }) => {
  if (result.passed) {
    console.log(`✓ ${taskId} 审查通过`)
  } else {
    console.log(`✗ ${taskId} 审查失败: ${result.summary}`)
  }
})

// 调度任务（自动触发 Agent 执行）
const assignments = await orchestrator.scheduleTasks()
console.log(`已分配 ${assignments.length} 个任务`)

// 获取实时状态
const status = orchestrator.getStatus()
console.log(`进度: ${status.progress}% (${status.completedTasks}/${status.totalTasks})`)
```

### 4. 完整示例

```typescript
// examples/parallel-development.ts
import { TeamsOrchestrator } from '@/lib/teams'

async function main() {
  const orchestrator = new TeamsOrchestrator({
    enableRealAgents: true,
  })

  // 注册 Agents
  orchestrator.registerAgents([
    { id: 'dev-001', type: 'developer', capabilities: ['typescript'], maxConcurrentTasks: 1 },
    { id: 'dev-002', type: 'developer', capabilities: ['typescript'], maxConcurrentTasks: 1 },
    { id: 'rev-001', type: 'reviewer', capabilities: ['review'], maxConcurrentTasks: 2 },
  ])

  // 添加多个并行任务
  const tasks = [
    {
      title: '实现用户模块',
      description: '创建用户模型和 CRUD 操作',
      targetFiles: ['src/models/user.ts', 'src/services/user.ts'],
      requiredCapabilities: ['typescript'],
    },
    {
      title: '实现订单模块',
      description: '创建订单模型和业务逻辑',
      targetFiles: ['src/models/order.ts', 'src/services/order.ts'],
      requiredCapabilities: ['typescript'],
    },
  ]

  for (const task of tasks) {
    orchestrator.addTask(task)
  }

  // 监控进度
  const interval = setInterval(() => {
    const status = orchestrator.getStatus()
    console.log(`[进度] ${status.progress}% | 进行中: ${status.runningTasks} | 已完成: ${status.completedTasks}`)

    if (status.completedTasks + status.failedTasks === status.totalTasks) {
      clearInterval(interval)
      console.log('所有任务完成！')
      orchestrator.cleanup()  // 清理 worktree
    }
  }, 5000)

  // 启动调度
  await orchestrator.scheduleTasks()
}

main().catch(console.error)
```

## 工作流说明

### 1. 任务调度流程

```
1. 添加任务 → 任务进入 pending 状态
2. scheduleTasks() → 检查依赖是否完成
3. 分配 Agent → 创建 worktree，启动 Claude Agent
4. Agent 开发 → 执行 TDD 流程（红→绿→重构）
5. 代码审查 → ReviewerAgent 检查代码质量
6. 审查通过 → 合并到主分支，标记完成
7. 审查失败 → 返回修改，自动重试
```

### 2. 隔离机制

每个 Dev Agent 在独立的 Git Worktree 中工作：

```
项目根目录
├── src/                    # 主代码
├── .claude/worktrees/
│   ├── dev-001/           # Agent-1 的工作目录
│   ├── dev-002/           # Agent-2 的工作目录
│   └── dev-003/           # Agent-3 的工作目录
```

### 3. TDD 流程

ClaudeDevAgent 执行的 TDD 步骤：

1. **编写测试**（红）
   - 分析需求，编写失败的测试
   - 运行 `npm test` 确认失败

2. **最小实现**（绿）
   - 编写最简单的代码使测试通过
   - 运行 `npm test` 确认通过

3. **重构**
   - 优化代码结构
   - 运行 `npm test && npm run build` 确认无回归

4. **输出结果**
   - 生成修改文件列表
   - 提交审查

## 配置选项

### TeamsOrchestrator 选项

```typescript
interface OrchestratorOptions {
  enableRealAgents?: boolean      // 启用真实的 Claude Agent（默认 false）
  worktreeBasePath?: string       // worktree 基础路径
}
```

### 任务配置

```typescript
interface CreateDevTaskOptions {
  id?: string                     // 任务 ID（自动生成）
  title: string                   // 任务标题
  description?: string            // 详细描述
  targetFiles: string[]           // 目标文件列表
  dependencies?: string[]         // 依赖的任务 ID
  requiredCapabilities?: string[] // 需要的 Agent 能力
  priority?: number               // 优先级（1-10，默认 5）
  estimatedComplexity?: 'S'|'M'|'L'|'XL'  // 复杂度（默认 M）
  maxRetries?: number             // 最大重试次数（默认 2）
}
```

## API 路由

启动开发服务器后，可以通过以下 API 管理任务：

```bash
# 获取状态
curl http://localhost:3000/api/teams

# 添加任务
curl -X POST http://localhost:3000/api/teams \
  -H "Content-Type: application/json" \
  -d '{
    "title": "新功能",
    "description": "实现某个功能",
    "targetFiles": ["src/feature.ts"],
    "requiredCapabilities": ["typescript"]
  }'

# 触发调度
curl -X POST http://localhost:3000/api/teams/schedule

# SSE 实时事件流
curl http://localhost:3000/api/teams/events
```

## Dashboard

访问 http://localhost:3000/teams 查看：

- 实时任务统计
- Agent 状态监控
- 开发进度百分比
- 手动调度按钮

## 环境要求

- Node.js >= 18
- Git >= 2.15（支持 worktree）
- Anthropic API Key

## 注意事项

1. **API Key 设置**：确保设置 `ANTHROPIC_API_KEY` 环境变量
2. **Git 工作区**：项目必须是 Git 仓库
3. **预算控制**：每个任务默认限制 $10 USD，可在代码中调整
4. **并发控制**：根据 API 配额调整 `maxConcurrentTasks`
