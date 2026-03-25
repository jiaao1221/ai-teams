# 开发阶段（Implementing Phase）改进计划

## 背景

当前开发阶段存在以下问题需要解决：
1. TDD 循环不完整（缺少 REFACTOR 阶段、"先红后绿"验证不强）
2. 任务解析鲁棒性不足（格式依赖强、解析容错低）
3. 代码同步限制（大文件截断、无二进制文件处理）
4. 缺少细粒度进度追踪
5. PR 创建后流程不完整（CI 监控未实际集成）
6. 门禁评估不完整（结构检查为空）
7. 并行开发配置复杂

---

## Phase 1: 强化 TDD 执行循环

**目标**: 实现完整的 RED-GREEN-REFACTOR 流程，强制验证测试先行

### 任务 1.1: 实现强制 RED 阶段验证
**文件**: `src/lib/orchestrator/tdd-runner.ts`

**实现内容**:
1. 在执行任务前，验证工作目录中不存在实现文件
2. LLM 首次调用必须只写测试文件（检测 `.test.` 或 `.spec.`）
3. 运行测试确认测试失败（RED 状态）
4. 如果测试通过，报错并提示 "必须先写失败的测试"

**测试**:
- `tests/orchestrator/tdd-runner.test.ts` - 新增 "should enforce RED phase first"
- 验证：不写测试直接写实现会失败
- 验证：写了测试但未失败会报错

### 任务 1.2: 实现 REFACTOR 阶段
**文件**: `src/lib/orchestrator/tdd-runner.ts`

**实现内容**:
1. 在测试通过后（GREEN 状态），添加 REFACTOR 提示
2. 发送系统消息："Tests are passing. Now refactor for clarity while keeping tests green."
3. 监控重构期间测试持续通过
4. 如果重构导致测试失败，回滚并重新尝试

**测试**:
- `tests/orchestrator/tdd-runner.test.ts` - 新增 "should complete full RED-GREEN-REFACTOR cycle"
- 验证：重构阶段会执行代码优化
- 验证：重构失败会回滚

---

## Phase 2: 增强任务解析与生成

**目标**: 提高任务解析的鲁棒性，支持更多格式

### 任务 2.1: 增强 Planner.parseTasks 容错
**文件**: `src/lib/orchestrator/planner.ts`

**实现内容**:
1. 支持更多任务定义格式：
   - 标准 JSON: `{ "tasks": [...] }`
   - Markdown 代码块: ```json\n{tasks}\n```
   - YAML 格式
   - 简化格式: `- [ ] Task Name | test.ts | impl.ts`
2. 当解析失败时，使用 LLM 重新格式化输出
3. 添加任务 ID 自动生成（如果未提供）

**测试**:
- `tests/orchestrator/planner.test.ts` - 新增多种格式解析测试

### 任务 2.2: 添加任务验证与修复
**文件**: `src/lib/orchestrator/planner.ts`

**实现内容**:
1. 实现 `validateAndFixTasks()` 方法
2. 检查并修复：
   - 缺失的 testFile/implFile（根据命名约定推断）
   - 循环依赖检测与报告
   - 重复任务 ID 检测
3. 返回修复报告供用户确认

**测试**:
- `tests/orchestrator/planner.test.ts` - 新增验证测试用例

---

## Phase 3: 优化代码同步与存储

**目标**: 解决大文件截断问题，优化存储策略

### 任务 3.1: 实现分块存储大文件
**文件**: `src/lib/orchestrator/runner.ts`

**实现内容**:
1. 修改 `syncCodeArtifacts()` 方法
2. 对于超过 10KB 的文件：
   - 存储元数据到数据库（path, size, hash, chunk_count）
   - 分块存储内容到文件系统（`data/artifacts/{projectId}/chunks/`）
3. 添加配置项 `MAX_ARTIFACT_CHUNK_SIZE`（默认 10KB）

**数据库变更**:
- 新增表 `artifact_chunks`: id, artifact_id, chunk_index, content, created_at

**测试**:
- `tests/orchestrator/runner-integration.test.ts` - 新增大文件同步测试

### 任务 3.2: 支持二进制文件处理
**文件**: `src/lib/orchestrator/runner.ts`

**实现内容**:
1. 检测文件类型（文本 vs 二进制）
2. 二进制文件只存储元数据（size, hash, mime_type）
3. 内容存储在文件系统中
4. 在 artifact 预览中显示 "Binary file (not shown)"

**测试**:
- 添加二进制文件同步测试

---

## Phase 4: 完善 PR 提交与 CI 集成

**目标**: 实现完整的 PR → CI → 合并自动化流程

### 任务 4.1: 实现 Webhook 处理
**文件**: `src/app/api/webhooks/github/route.ts` (新建)

**实现内容**:
1. 创建 GitHub webhook 接收端点
2. 处理事件：
   - `pull_request`: 同步 PR 状态到数据库
   - `check_suite` / `check_run`: 更新 CI 状态
   - `pull_request_review`: 处理审批事件
3. 验证 webhook signature

**数据库变更**:
- 新增表 `pr_status`: id, project_id, pr_number, status, ci_status, last_updated

**测试**:
- `tests/api/webhooks/github.test.ts`

### 任务 4.2: 实现自动合并与继续工作流
**文件**: `src/lib/orchestrator/runner.ts`

**实现内容**:
1. 当 PR 通过 CI 且获得审批后，自动调用 `mergePRAndContinue()`
2. 合并成功后，触发工作流进入下一阶段
3. 添加 `WAIT_FOR_HUMAN_APPROVAL` 配置（默认 true，可关闭实现全自动化）

**测试**:
- `tests/orchestrator/workflow-code-submission.test.ts` - 补充自动合并测试

---

## Phase 5: 增强门禁评估

**目标**: 完善 implementing→finishing 门禁的结构检查

### 任务 5.1: 添加代码结构检查
**文件**: `src/lib/orchestrator/gate-evaluator.ts`

**实现内容**:
1. 在 `GATE_SPECS["implementing->finishing"]` 中添加结构检查：
   - 检查是否生成了计划中的文件
   - 检查代码文件是否有基本结构（函数/类定义）
   - 检查测试文件是否存在
2. 通过 sandbox 执行文件系统检查

**测试**:
- `tests/orchestrator/gate-evaluator.test.ts` - 新增代码结构检查测试

### 任务 5.2: 集成静态分析
**文件**: `src/lib/orchestrator/gate-evaluator.ts`

**实现内容**:
1. 在门禁评估中运行：
   - ESLint（检查代码风格）
   - TypeScript 编译检查
   - 简单的复杂度检查（函数长度、嵌套深度）
2. 将结果纳入评分维度

**测试**:
- 新增静态分析集成测试

---

## 依赖关系

```
Phase 1 (TDD强化)
    ↓
Phase 2 (任务解析) ─→ Phase 3 (代码同步)
    ↓                    ↓
Phase 4 (PR集成) ←───────┘
    ↓
Phase 5 (门禁增强)
```

---

## 验收标准

1. **TDD 强化**: 所有测试用例必须验证 RED→GREEN→REFACTOR 完整周期
2. **任务解析**: 支持至少 4 种不同格式的任务定义
3. **代码同步**: 支持 1MB+ 文件无损同步
4. **PR 集成**: Webhook 能正确处理 GitHub 事件并更新工作流状态
5. **门禁增强**: implementing→finishing 门禁至少包含 3 项结构检查

---

## 风险与缓解

| 风险 | 可能性 | 影响 | 缓解措施 |
|------|--------|------|----------|
| LLM 不遵守 TDD 顺序 | 中 | 高 | 添加验证逻辑，失败时重试并提示 |
| Webhook 配置复杂 | 高 | 中 | 提供详细的配置文档和 CLI 工具 |
| 大文件存储性能问题 | 低 | 中 | 添加流式处理和进度通知 |
| 静态分析工具缺失 | 中 | 低 | 优雅降级，记录警告但不阻塞 |
