# AI Teams 实施计划

## 目标

将当前 V1 原型（5阶段演示版本）演进为完整可用的 AI 驱动软件开发平台。

## 当前状态

- ✅ 基础数据层（SQLite + Drizzle ORM）
- ✅ 5阶段流水线框架（brainstorming → ui_design → planning → implementing → finishing）
- ✅ 基础门禁系统（结构检查 + LLM评分）
- ✅ 头脑风暴聊天交互
- ✅ 基础 SSE 事件流
- ⚠️ Agent Worker 框架（仅基础 IPC）
- ⚠️ Docker 沙箱（仅容器管理，无文件挂载）
- ❌ 文件系统工具（无法读写代码文件）
- ❌ TDD 循环实现
- ❌ 并行任务调度
- ❌ 事件溯源恢复

## 阶段划分

### Phase 1: 核心执行能力（P0 - 阻塞性问题）

**目标**: 让工作流能真正生成并保存代码文件

#### 1.1 沙箱文件系统挂载
- **文件**: `src/lib/sandbox/manager.ts`
- **任务**:
  - 修改 `create()` 方法，为每个项目创建独立目录挂载到容器
  - 目录结构: `data/sandboxes/{projectId}/workspace/`
  - 将宿主机目录绑定挂载到容器 `/home/sandbox/workspace`
  - 确保容器内非root用户有写权限

#### 1.2 Agent 工具系统实现
- **新文件**: `src/lib/agents/tools/file-read.ts`
- **新文件**: `src/lib/agents/tools/file-write.ts`
- **新文件**: `src/lib/agents/tools/shell-exec.ts`
- **新文件**: `src/lib/agents/tools/index.ts`
- **任务**:
  - 实现 FileReadTool: 读取沙箱内文件内容
  - 实现 FileWriteTool: 写入文件到沙箱
  - 实现 ShellExecTool: 在沙箱内执行命令（npm install, npm test等）
  - 每个工具返回结构化结果（success, output, error）

#### 1.3 Agent Worker 增强
- **文件**: `src/lib/agents/worker.ts`
- **文件**: `src/lib/agents/runtime.ts`（重构）
- **任务**:
  - Worker 支持工具调用协议（接收 tool_call 消息）
  - 在沙箱上下文中执行工具
  - 将工具结果返回给主进程
  - 支持多轮对话（工具结果 → LLM → 可能的新工具调用）

#### 1.4 实现阶段代码生成
- **文件**: `src/lib/orchestrator/runner.ts`
- **任务**:
  - 修改 `implementing` 阶段任务描述，要求使用工具写入文件
  - LLM 输出解析：识别文件操作意图
  - 或通过工具调用让 LLM 直接操作文件
  - 生成的代码文件保存到沙箱并记录为 artifact

#### 1.5 验收标准
- [ ] 创建工作流后，implementing 阶段能在沙箱中生成真实代码文件
- [ ] 文件可通过 API 读取并在 UI 中展示
- [ ] `npm install` 和 `npm test` 可在沙箱内执行

---

### Phase 2: TDD 循环与任务细化（P1 - 核心功能）

**目标**: 实现规划到实现的 TDD 闭环

#### 2.1 规划阶段任务拆分
- **文件**: `src/lib/orchestrator/planner.ts`（新建）
- **任务**:
  - 规划阶段输出不再是大段文本，而是结构化任务列表
  - 每个任务包含：id, description, testFile, implFile, dependencies
  - 任务间形成 DAG（有向无环图）

#### 2.2 子任务执行引擎
- **文件**: `src/lib/orchestrator/sub-workflow.ts`（增强）
- **文件**: `src/lib/orchestrator/scheduler.ts`（新建）
- **任务**:
  - 实现 DAG 调度器：计算任务入度，找出可并行执行的任务
  - 为每个子任务创建独立 Agent 执行
  - 无依赖关系的任务并行分派

#### 2.3 TDD 循环实现
- **文件**: `src/lib/orchestrator/tdd-runner.ts`（新建）
- **任务**:
  - RED: 要求 LLM 先写测试（使用 FileWriteTool 写入测试文件）
  - GREEN: 运行测试验证失败（ShellExecTool 运行 npm test）
  - GREEN: 要求 LLM 写最小实现使测试通过
  - GREEN: 运行测试验证通过
  - REFACTOR: （可选）代码质量检查
  - 每步结果记录到数据库

#### 2.4 验收标准
- [ ] 规划阶段输出结构化任务列表
- [ ] 实现阶段按任务列表逐个执行 TDD 循环
- [ ] 每个任务完成后沙箱中有对应的测试文件和实现文件
- [ ] 任务依赖关系正确（B依赖A时，A完成后才执行B）

---

### Phase 3: 可靠性与恢复（P1 - 生产可用）

**目标**: 进程崩溃后可恢复，LLM 失败可重试

#### 3.1 事件溯源完善
- **文件**: `src/lib/orchestrator/event-store.ts`（新建）
- **任务**:
  - 所有状态变更必须先写入 `workflow_events` 表
  - 事件类型：phase_started, task_started, tool_called, task_completed, gate_evaluated 等
  - 每个事件包含完整上下文（重放所需的所有信息）

#### 3.2 状态重放机制
- **文件**: `src/lib/orchestrator/recovery.ts`（新建）
- **任务**:
  - 从事件日志重建工作流状态
  - 识别最近完成的检查点（task_completed）
  - 支持从指定检查点恢复执行

#### 3.3 Agent 崩溃恢复
- **文件**: `src/lib/agents/runtime.ts`
- **任务**:
  - 监控子进程退出事件
  - 自动重启 Agent 并恢复未完成任务
  - 连续崩溃3次后暂停工作流并通知用户

#### 3.4 LLM 失败处理
- **文件**: `src/lib/llm/retry.ts`（新建）
- **任务**:
  - 指数退避重试（最多3次）
  - Token 超限时的上下文压缩
  - 支持 fallback 模型切换

#### 3.5 验收标准
- [ ] 强制杀死 Agent 进程后，工作流能自动恢复继续执行
- [ ] LLM API 临时失败时能自动重试
- [ ] 工作流状态可从事件日志完整重建

---

### Phase 4: 扩展阶段与门禁（P2 - 功能完整）

**目标**: 补全10阶段流水线

#### 4.1 detailed_design 阶段
- **文件**: `src/lib/shared/v1-phases.ts`
- **任务**:
  - 添加 detailed_design 阶段配置
  - 产出物：HLD文档（架构设计）、LLD文档（详细设计）
  - 任务拆分：将规划阶段输出转为 SR/AR 任务

#### 4.2 security_audit 阶段
- **文件**: `src/lib/orchestrator/security-scanner.ts`（新建）
- **任务**:
  - 集成 SAST 扫描（如 semgrep）
  - 依赖漏洞扫描（npm audit）
  - 密钥扫描（gitleaks 或自定义规则）

#### 4.3 delivery 阶段
- **文件**: `src/lib/orchestrator/deployer.ts`（新建）
- **任务**:
  - 构建 Docker 镜像
  - 部署到 staging 环境
  - 冒烟测试

#### 4.4 后期阶段门禁
- **文件**: `src/lib/orchestrator/gate-evaluator.ts`
- **任务**:
  - implementing → security_audit: 代码质量门禁
  - security_audit → finishing: 安全扫描门禁
  - finishing → delivery: 测试覆盖率门禁

#### 4.5 验收标准
- [ ] 10阶段流水线完整可运行
- [ ] 各阶段门禁正常评估
- [ ] security_audit 能发现明显的安全问题

---

### Phase 5: 用户体验增强（P2 - 竞争力）

**目标**: 提升平台易用性和可观测性

#### 5.1 多模型支持
- **文件**: `src/lib/llm/google.ts`（新建）
- **文件**: `src/lib/llm/ollama.ts`（新建）
- **任务**:
  - 实现 Gemini 适配器
  - 实现 Ollama 本地模型适配器
  - 项目配置可选择模型

#### 5.2 API Key 加密
- **文件**: `src/lib/crypto/vault.ts`（新建）
- **任务**:
  - PBKDF2 派生密钥
  - AES-256-GCM 加密 API Keys
  - 用户 master password 输入界面

#### 5.3 监控视图
- **文件**: `src/components/workflow/monitor-panel.tsx`（新建）
- **任务**:
  - Token 消耗统计图表
  - 任务执行时间线
  - 错误告警列表

#### 5.4 代码预览增强
- **文件**: `src/components/workflow/code-preview.tsx`（新建）
- **任务**:
  - 语法高亮
  - 文件树导航
  - diff 视图（版本对比）

#### 5.5 验收标准
- [ ] 支持 GPT-4/Claude/Gemini 切换
- [ ] API Keys 加密存储
- [ ] 实时监控面板展示关键指标

---

### Phase 6: 部署与文档（P3 - 交付）

**目标**: 可交付的自托管方案

#### 6.1 Docker Compose 配置
- **新文件**: `docker-compose.yml`
- **新文件**: `Dockerfile`
- **新文件**: `sandbox/Dockerfile`
- **任务**:
  - Next.js 应用容器化
  - 沙箱基础镜像构建
  - docker-socket-proxy 安全配置
  - 数据卷持久化配置

#### 6.2 文档完善
- **文件**: `README.md`（重写）
- **新文件**: `docs/quickstart.md`
- **新文件**: `docs/architecture.md`
- **新文件**: `docs/api-reference.md`
- **任务**:
  - 快速开始指南
  - 架构设计文档
  - API 接口文档
  - 部署指南

#### 6.3 E2E 测试
- **文件**: `e2e/workflow.spec.ts`
- **任务**:
  - 完整工作流端到端测试
  - 门禁审批流程测试
  - 错误恢复场景测试

#### 6.4 验收标准
- [ ] `docker-compose up` 一键启动
- [ ] 新用户能在10分钟内创建并运行第一个项目
- [ ] E2E 测试通过率 100%

---

## 依赖关系图

```
Phase 1 (核心执行)
    │
    ▼
Phase 2 (TDD循环) ──→ Phase 3 (可靠性)
    │                       │
    ▼                       ▼
Phase 4 (扩展阶段) ←────────┘
    │
    ▼
Phase 5 (用户体验)
    │
    ▼
Phase 6 (部署交付)
```

## 关键决策点

1. **Phase 1 完成后**: 评估是否需要调整 Agent 工具协议
2. **Phase 2 完成后**: 决定是否支持并行任务（复杂度 vs 效率）
3. **Phase 3 完成后**: 确定是否投入生产环境测试
4. **Phase 4 前**: 确认后期阶段（delivery/operations）的业务优先级

## 风险管理

| 风险 | 可能性 | 影响 | 缓解措施 |
|------|--------|------|----------|
| LLM 工具调用不稳定 | 高 | 高 | 预留 Function Calling 适配方案 |
| 沙箱性能瓶颈 | 中 | 中 | 限制并发数，支持远程 Docker Host |
| 事件溯源性能 | 低 | 中 | 定期快照压缩事件日志 |
| Token 成本过高 | 中 | 高 | 支持本地模型 fallback |
