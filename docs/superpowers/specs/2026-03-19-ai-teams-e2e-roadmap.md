# AI Teams 端到端自动化交付平台 — 产品演进路线图

> 版本：1.0 | 日期：2026-03-19 | 状态：Draft

## 目录

1. [产品愿景与定位](#1-产品愿景与定位)
2. [Agent 角色体系](#2-agent-角色体系)
3. [工作流引擎演进](#3-工作流引擎演进)
4. [工具生态系统](#4-工具生态系统)
5. [Agent 间通信与协作](#5-agent-间通信与协作)
6. [全托管执行流程（V 模型）](#6-全托管执行流程v-模型)
7. [可观测性与度量](#7-可观测性与度量)
8. [版本路线图与里程碑](#8-版本路线图与里程碑)

---

## 1. 产品愿景与定位

**产品定位**：AI Teams 是一个多 Agent 协作的软件工程自动化平台，模拟完整的虚拟软件团队，端到端全自动完成从产品发现到持续运营的全生命周期。

**核心价值主张**：用户描述想法，AI Teams 全自动完成设计、开发、测试、部署和运维。人类仅在关键 Gate 做审批决策。

**目标项目规模**：大型微服务架构项目（多仓库、多服务、跨服务依赖）。

**部署模式**：私有化部署，Agent 管理用户自己的基础设施和代码仓库。

---

## 2. Agent 角色体系

### 2.1 完整角色清单（11 个角色）

| 角色 | 阶段 | 核心产出 |
|------|------|----------|
| **Product Manager** | Discovery → Release Planning | 市场调研报告、用户画像、PRD（含 Epic/Story/AC）、版本规划、RICE 优先级矩阵 |
| **UX Designer** | Discovery | 用户流程图、信息架构、线框图/原型、设计系统（design tokens）、A11y 审查报告 |
| **Architect** | Planning | 技术选型报告 + ADR、系统架构图（C4）、组网图（网络拓扑）、数据流图、API 契约（OpenAPI）、数据模型（ER 图）、IaC 模板 |
| **SE（系统工程师）** | Detailed Design | HLD（概要设计）、LLD（详细设计）、SR/AR 拆分与分配、接口定义、模块间依赖分析 |
| **Engineer（多实例）** | Implementation | 代码实现（TDD）、单元测试、代码自测、git 分支管理 |
| **QA Engineer（多实例）** | Detailed Design → Implementation → Finishing → Delivery | 测试计划、测试用例设计、自动化测试脚本（单元/集成/E2E/性能）、测试报告、覆盖率报告 |
| **Code Reviewer** | Implementation（合入门禁）→ Finishing（全局审查） | 代码检视意见、合入/打回决策、代码规范合规检查、跨服务一致性审查 |
| **Security Engineer** | Security Audit | SAST/SCA 扫描报告、密钥泄露报告、安全修复建议 |
| **DevOps Engineer** | Delivery | CI/CD 配置、Docker 镜像、K8s 部署、环境管理、发布执行 |
| **SRE Engineer** | Operations | 监控配置、告警规则、事故分析报告、SLO 报告、容量规划 |
| **Release Manager** | 跨版本 | 版本计划、changelog、发布协调、多服务发布编排、回滚决策 |

### 2.2 关键设计说明

- **SE 是核心衔接角色**：位于 Architect 和 Engineer 之间，将架构设计转化为可执行的开发任务。输出 HLD/LLD，将需求拆分为 SR（Software Requirement，功能实现任务）和 AR（Architecture Requirement，架构/基础设施任务），分配给不同 Engineer 并行开发。
- **Engineer 和 QA 都是多实例**：一个子工作流内可同时 spawn 多个 Engineer Agent 并行开发不同 SR/AR，多个 QA Agent 并行编写不同模块的测试用例。
- **PM 产出为正式 PRD**：包含完整的 Epic → Story → AC 层级结构，以及版本规划（哪些需求进哪个版本）。
- **Architect 输出完整架构交付物集**：技术选型报告、架构图、组网图、数据流图、API 契约等，不仅仅是文字描述。

### 2.3 Agent 通用能力

- 共享知识库访问：设计文档、API 契约、代码规范
- Agent 间直接通信：QA 发现 bug 可直接与 Engineer 对话
- 长期记忆：跨 workflow run 的经验积累和模式复用

---

## 3. 工作流引擎演进

### 3.1 阶段扩展（V1 的 4 阶段 → 最终 10 阶段）

```
IDEA
  → Discovery（产品发现 + UX 设计）              [V2 新增]
  → Brainstorming（需求规格）                     [V1 已有，增强]
  → Planning（架构设计）                          [V1 已有，增强]
  → Detailed Design（详细设计 + SR/AR 拆分）      [V2 新增]
  → Implementation（并行开发 + 并行测试）          [V1 已有，增强]
  → Security Audit（安全审计）                    [V2 新增]
  → Finishing（集成验证 + 系统测试）               [V1 已有，增强]
  → Delivery（CI/CD + 部署）                      [V3 新增]
  → Operations（监控 + 运维）                     [V4 新增]
  → Iteration（版本迭代闭环）                     [V4 新增]
DONE
```

### 3.2 引擎能力演进矩阵

| 能力 | V1 | V2 | V3 | V4 |
|------|----|----|----|----|
| 线性阶段执行 | ✅ | ✅ | ✅ | ✅ |
| 条件分支 | ❌ | ✅ | ✅ | ✅ |
| 并行阶段 | ❌ | ✅ | ✅ | ✅ |
| 循环/重试 | ❌ | ✅ | ✅ | ✅ |
| 子工作流 | ❌ | ✅ | ✅ | ✅ |
| 跨工作流依赖 | ❌ | ❌ | ✅ | ✅ |
| 事件驱动触发 | ❌ | ❌ | ❌ | ✅ |
| 多版本并行迭代 | ❌ | ✅ | ✅ | ✅ |

### 3.3 子工作流机制

大型微服务项目在 Detailed Design 阶段由 SE 拆解为多个子项目（每个微服务一个），每个子项目生成独立的子工作流：

```
主工作流: Discovery → Brainstorming → Planning → Detailed Design
                                                      ↓ SE 拆分
                        ┌─ 子工作流A: Implementation → Security → Finishing
                        ├─ 子工作流B: Implementation → Security → Finishing
                        └─ 子工作流C: Implementation → Security → Finishing
                                        ↓ 汇聚
                                    集成测试 → Delivery
```

### 3.4 Gate 类型

V1 的 gate 基础类型（auto/human/hybrid）保留，作为 Gate 的执行模式。在此基础上，通过条件模板定义专用 Gate：

**基础类型（DB schema 中的 type 字段）：**

| 基础类型 | 说明 |
|----------|------|
| `auto` | 自动评估条件，全部满足即通过 |
| `human` | 需要人类审批 |
| `hybrid` | 自动条件 + 人类审批 |

**条件模板（基于 auto 类型的预定义条件集）：**

| 模板名称 | 基础类型 | 条件集 | 版本 |
|----------|----------|--------|------|
| `merge_gate` | auto | lint + test + coverage + review 全通过 | V2 |
| `security_gate` | auto | SAST + SCA + secret scan 全通过 | V2 |
| `integration_gate` | auto | 跨服务集成测试通过 | V3 |
| `rollback_gate` | auto | 部署后健康检查，失败触发回滚 | V3 |

**工作流同步原语（独立于质量 Gate）：**

| 原语 | 说明 | 版本 |
|------|------|------|
| `dependency_gate` | 等待上游子工作流完成后放行，不做质量判断 | V2 |

### 3.5 阶段循环与重试策略

当 Gate 失败导致阶段回退时（如 Security Audit 失败回退到 Implementation），适用以下策略：

- **最大重试次数**：同一 Gate 最多重试 3 次，超过后暂停工作流并通知人类
- **失败分类**：
  - 相同失败（same issue）：同一扫描规则/同一测试用例连续失败，计入重试计数
  - 新失败（new issue）：不同的失败原因，重置该 issue 的重试计数
- **退避策略**：第 2 次重试前，Agent 必须先分析前次失败的根因并在修复说明中引用；第 3 次重试升级为人类介入
- **死循环防护**：如果两个阶段之间的回退循环总次数超过 5 次，强制暂停并通知人类决策

---

## 4. 工具生态系统

### 4.1 工具分层架构

```
┌─ 基础工具层（所有 Agent 可用）
│   file_read, file_write, shell（V1 已有）
│   + web_search, http_client                    [V2]
│   + kb_query（共享知识库检索）                    [V2]
│
├─ 开发工具层
│   + git（branch/commit/PR/merge/conflict）     [V2]
│   + code_index（RAG 检索，大代码库导航）         [V2]
│   + database（SQL 执行、migration 管理）         [V2]
│   + browser（启动、截图、DOM 检查、E2E 测试）    [V2]
│   + package_manager（npm/pip/go mod 操作）      [V2]
│
├─ 设计工具层
│   + image_generate（线框图、UI 原型）            [V2]
│   + design_token（设计系统管理）                  [V2]
│   + diagram（C4/流程图/架构图/组网图/ER图生成）   [V2]
│
├─ 安全工具层
│   + sast_scan（Semgrep/CodeQL 静态扫描）         [V2]
│   + dependency_audit（npm audit/Snyk）           [V2]
│   + secret_scan（密钥泄露检测）                   [V2]
│
├─ 运维工具层
│   + docker（镜像构建/推送/容器管理）              [V3]
│   + k8s_api（deployment/service/ingress 管理）   [V3]
│   + ci_pipeline（生成并触发 GitHub Actions 等）   [V3]
│   + cloud_api（AWS/GCP/Azure 资源管理）          [V3]
│
└─ 监控工具层
    + monitoring_api（Prometheus 配置/查询）        [V4]
    + log_query（ELK/Loki 日志检索）               [V4]
    + alert_api（告警规则管理/事件查询）             [V4]
    + notification（Slack/邮件/webhook 通知）       [V4]
```

### 4.2 工具注册机制增强

- **权限控制**：不同 Agent 角色只能访问授权的工具集
- **沙箱隔离**：危险操作（shell、docker、k8s_api）在 Docker sandbox 内执行
- **工具链组合**：支持将多个工具组合为一个高级操作（如"部署" = docker build + push + k8s apply + health check）
- **自定义插件**：用户可注册自己的工具（内部 API、私有 registry 等）

### 4.3 代码索引/RAG（V2 核心能力）

大型微服务项目的代码量远超 LLM 上下文窗口，`code_index` 工具是关键：

- 对项目代码建立向量索引（文件级 + 函数级）
- Agent 通过语义检索找到相关代码片段，而不是读整个文件
- 增量更新：代码变更后自动更新索引
- 跨仓库检索：微服务架构下需要跨多个 repo 搜索

---

## 5. Agent 间通信与协作

### 5.1 通信模型

```
┌─────────────────────────────────────────┐
│              Orchestrator               │
│         （全局调度 + 状态管理）            │
└──────┬──────────┬──────────┬────────────┘
       │ 任务分派  │ 状态上报  │ Gate 评估
       ▼          ▼          ▼
┌──────────┐ ┌──────────┐ ┌──────────┐
│ Agent A  │←→│ Agent B  │←→│ Agent C  │
│(Engineer)│  │  (QA)    │  │(Reviewer)│
└──────────┘ └──────────┘ └──────────┘
     ↕ 直接通信（V2 新增）  ↕
```

### 5.2 三种通信模式

| 模式 | 场景 | 实现 |
|------|------|------|
| 任务派发（V1 已有） | Orchestrator 分配任务给 Agent | IPC message: task_assign |
| 制品传递（V1 已有） | 上游 Agent 产出 artifact，下游 Agent 消费 | artifact 表 + contentRef |
| 直接对话（V2 新增） | QA 发现 bug 需要和 Engineer 讨论细节 | Agent 间 IPC channel，对话记录存入 messages 表 |

### 5.3 共享知识库

所有 Agent 共享的结构化上下文：

- 设计文档（PRD、架构文档、UX 规范）
- API 契约（OpenAPI spec，服务间接口定义）
- 代码规范（lint 规则、命名约定、项目特定约定）
- 决策记录（ADR，为什么选 A 不选 B）
- 项目记忆（跨 run 的经验积累，如"这个模块并发测试容易失败"）

存储为独立的 `knowledge_base` 表，Agent 通过 `kb_query` 工具按需检索。

### 5.4 并行开发冲突解决

多个 Agent 并行开发时的文件冲突处理：

1. **文件级乐观锁**：Agent 开始编辑前声明 intent（"我要改 user-service/auth.ts"）
2. **冲突检测**：Orchestrator 发现两个 Agent 声明了同一文件，自动串行化
3. **合并策略**：如果已产生冲突，由 Reviewer Agent 执行 3-way merge
4. **回退机制**：merge 失败则回退后一个 Agent 的变更，重新基于最新代码执行

---

## 6. 全托管执行流程（V 模型）

### 6.1 V 模型对应关系

> 注：经典 V 模型中每个设计阶段对应一个验证阶段。Discovery ←→ Operations 是对 V 模型的扩展——Operations 不验证 Discovery 的产出，而是生成新的输入反馈到下一轮 Discovery，形成持续迭代闭环。

```
左侧（设计）                              右侧（验证）
─────────────                          ─────────────
Discovery（产品发现）          ←→    Operations（运营验证）
  PRD + UX 方案                        运营数据反馈到产品迭代

Brainstorming（需求规格）      ←→    System Test（系统测试）
  SRS + 验收标准                       E2E 测试验证需求

Planning（架构设计）           ←→    Integration Test（集成测试）
  架构图 + API 契约                    跨服务集成验证架构

Detailed Design（详细设计）    ←→    Unit Test（单元测试）
  HLD/LLD + SR/AR                     单元测试验证详细设计

              Implementation（编码）
              TDD：测试先行，代码跟进
```

### 6.2 完整执行流程

#### Phase 1: Discovery + Release Planning

```
用户想法
  → PM Agent: 市场调研（web_search）、竞品分析、用户画像
  → PM Agent: Epic 拆解 → User Story → Acceptance Criteria
  → PM Agent: RICE 优先级排序
  → PM Agent: 版本规划（确定当前版本做哪些 Story）
  → UX Agent: 用户流程图、信息架构
  → UX Agent: 线框图/原型（image_generate）、设计系统
  → Gate: PRD + 版本计划 + UX 方案 → 人类审批
```

#### Phase 2: Brainstorming（需求规格）

```
  → PM Agent: 将版本内 Story 细化为 SRS（软件需求规格）
  → PM Agent: 每个 Story 定义验收标准
  → Gate: SRS + AC → AI Review → 人类审批
```

#### Phase 3: Planning（架构设计）

```
  → Architect Agent: 技术选型 + ADR
  → Architect Agent: 系统架构图（C4 四层）
  → Architect Agent: 组网图（网络拓扑、服务部署位置）
  → Architect Agent: 数据流图（服务间数据流转）
  → Architect Agent: API 契约定义（OpenAPI spec）
  → Architect Agent: 数据模型设计（ER 图）
  → Architect Agent: 微服务边界划分
  → Gate: 架构交付物集 → AI Review → 人类审批
```

#### Phase 4: Detailed Design（详细设计）

```
  → SE Agent: 概要设计（HLD）— 模块划分、接口定义、交互序列图
  → SE Agent: 详细设计（LLD）— 类图、状态机、算法描述
  → SE Agent: 拆分 SR（功能需求任务）和 AR（架构需求任务）
  → SE Agent: 定义 SR/AR 间依赖关系（DAG）
  → SE Agent: 分配 SR/AR 给不同 Engineer（按模块/服务）
  → QA Agent: 同步开始编写测试计划和测试用例（与开发并行）
  → Gate: HLD + LLD + SR/AR 列表 → AI Review → 人类审批
```

#### Phase 5: Implementation（并行开发 + 并行测试）

```
  开发侧（多 Engineer 并行）：
  ┌─ Engineer-A: SR-001（用户服务-注册模块）→ TDD → commit → 提交合入
  ├─ Engineer-B: SR-002（用户服务-认证模块）→ TDD → commit → 提交合入
  ├─ Engineer-C: AR-001（API 网关配置）→ TDD → commit → 提交合入
  └─ Engineer-D: SR-003（消息服务-频道模块）→ TDD → commit → 提交合入

  测试侧（多 QA 并行，与开发同步）：
  ┌─ QA-A: 编写用户服务自动化测试用例
  ├─ QA-B: 编写消息服务自动化测试用例
  └─ QA-C: 编写集成测试 + E2E 测试脚本

  代码合入门禁（每个 SR/AR 合入前）：
  1. Engineer 完成开发 → 创建 MR/PR（feature branch → develop）
  2. 自动化门禁检查：
     - lint + type check 通过
     - 单元测试全部通过
     - 测试覆盖率达标（≥80%）
     - 安全扫描无高危漏洞
     - 构建成功
  3. Code Reviewer Agent 执行代码检视：
     - 是否符合 HLD/LLD 设计
     - 代码规范合规
     - 性能/安全审查
     - 给出 approve / request changes
  4. request changes → Engineer 修改 → 重新提交 → 重新检视
  5. approve + 门禁全通过 → 自动合入

  分支策略：
  main ← develop ← feature/SR-001, feature/SR-002, ...
  每个 SR/AR 一个 feature 分支，合入 develop 需过门禁
```

#### Phase 6: Security Audit

```
  → Security Agent: SAST 静态扫描（每个服务）
  → Security Agent: SCA 依赖漏洞检查
  → Security Agent: 密钥泄露检测
  → Security Agent: 生成安全报告 + 修复建议
  → 如有漏洞 → 回退到 Implementation，Engineer 修复 → 重新扫描
  → Gate: 安全扫描全部通过（security_gate）
```

#### Phase 7: Finishing（集成验证 + 系统测试）

```
  → QA Agent: 执行集成测试套件（验证架构层面）
  → QA Agent: 执行 E2E 测试套件（验证需求层面）
  → QA Agent: 性能测试（负载/压力）
  → QA Agent: 视觉回归测试
  → Reviewer Agent: 全局 code review（跨服务一致性）
  → QA Agent: 生成完整测试报告 + 覆盖率报告
  → Gate: 全部测试通过 + 覆盖率达标 + 无遗留高危 bug
```

#### Phase 8: Delivery（CI/CD + 部署）

```
  → DevOps Agent: 生成/更新 CI/CD 流水线配置
  → DevOps Agent: 构建 Docker 镜像、推送 registry
  → DevOps Agent: 部署到 staging 环境
  → QA Agent: staging 环境冒烟测试
  → DevOps Agent: 蓝绿/金丝雀部署到 production
  → DevOps Agent: 健康检查
  → Gate: 健康检查通过 → 部署完成；失败 → 自动回滚（rollback_gate）
```

#### Phase 9: Operations（持续运营）

```
  → SRE Agent: 配置监控仪表盘（Prometheus + Grafana）
  → SRE Agent: 配置告警规则
  → SRE Agent: 配置日志聚合
  → 持续监听：
    → 告警触发 → SRE Agent 分析日志 → 定位根因
    → 自动生成修复 PR → 触发新的 Implementation 子工作流
    → Release Manager: 协调 hotfix 发布
  → 周期性：
    → SRE Agent: SLO 报告、容量规划建议
```

#### Phase 10: Iteration（版本迭代闭环）

```
  → PM Agent: 收集运营数据 + 用户反馈
  → PM Agent: 分析反馈，更新需求池
  → PM Agent: 规划下一版本的 Story 范围
  → 进入下一轮 Discovery → ... → Delivery
  → 多版本可并行：v1.1 在开发时，v1.0 在运维
```

---

## 7. 可观测性与度量

### 7.1 执行可观测性（实时）

- 工作流执行大盘：当前阶段、各子工作流进度、Agent 状态
- 实时日志流：每个 Agent 的操作日志（工具调用、LLM 对话摘要）
- Gate 状态看板：哪些 Gate 通过了、哪些在等待、哪些失败了
- 阻塞告警：某个任务卡住超过阈值自动通知用户

### 7.2 质量度量（每次 run）

- 测试覆盖率（单元/集成/E2E）
- 安全扫描结果（漏洞数量/严重级别）
- Code Review 通过率（首次通过 vs 返工次数）
- Bug 密度（每千行代码的缺陷数）
- 架构合规性（实际代码是否符合设计文档）

### 7.3 成本度量（累计）

- LLM token 消耗：按 Agent、按阶段、按模型分别统计
- 计算资源：sandbox 容器运行时长、CI/CD 执行时长
- 时间成本：每个阶段耗时、端到端总耗时
- 返工成本：因 Gate 失败导致的重复执行占比

### 7.4 数据存储

扩展现有 `workflow_events` 表，增加 metrics 类型事件，支持聚合查询。

---

## 8. 版本路线图与里程碑

### V2：完善开发流程（深度优先）

**目标**：让 AI Teams 能全自动交付一个完整的微服务项目（从想法到代码交付）

#### V2.0：引擎基础 + 核心工具

优先级最高，后续所有能力依赖此基础。

- 工作流引擎升级：条件分支、并行阶段、循环重试、子工作流
- 工具扩展（基础）：git、code_index、web_search、http_client、kb_query
- Agent 间直接通信机制
- 共享知识库（`knowledge_base` 表 + `kb_query` 工具）
- 阶段循环重试策略（max 3 次 + 死循环防护）

#### V2.1：角色扩展 + 流程补全

在引擎基础上补齐角色和阶段。

- 新增 SE Agent + Detailed Design 阶段
- SE 输出 HLD/LLD，拆分 SR/AR 并分配
- PM 产出升级为正式 PRD（Epic/Story/AC + 版本规划 + RICE 排序）
- Architect 产出升级为完整架构交付物集（架构图、组网图、数据流图、API 契约、ER 图、ADR）
- 工具扩展（设计）：diagram、database、package_manager
- 新增 UX Designer Agent + Discovery 阶段
- 工具扩展（UX）：image_generate、design_token、browser

#### V2.2：并行开发 + 质量门禁

多 Agent 并行协作和代码质量保障。

- 多 Engineer 并行开发 + 多 QA 并行测试
- 并行开发冲突解决机制（文件级乐观锁 + 3-way merge）
- 代码合入门禁（merge_gate：自动化检查 + Code Reviewer 检视）
- git 分支管理（feature branch → develop → main）
- 测试金字塔完整覆盖（单元/集成/E2E/性能）

#### V2.3：安全 + 可观测性 + 版本管理

收尾能力，形成完整的 V2 闭环。

- 新增 Security Engineer Agent + Security Audit 阶段
- 工具扩展（安全）：sast_scan、dependency_audit、secret_scan
- 执行可观测性大盘 + 质量度量
- 版本迭代管理（Release Planning + 多版本并行）
- DB schema 扩展：`knowledge_base` 表、SR/AR 任务模型、metrics 事件类型

### V3：打通交付运维

**目标**：代码不仅能写出来，还能自动部署上线

**关键交付物**：

- 新增 DevOps Engineer Agent + Release Manager Agent
- 新增 Delivery 阶段
- 工具扩展：docker、k8s_api、ci_pipeline、cloud_api
- 跨工作流依赖（服务 A 变更触发服务 B 重新测试）
- 蓝绿/金丝雀部署 + 自动回滚
- 成本度量

### V4：持续运营闭环

**目标**：部署后持续监控，异常自动修复，运营数据驱动下一轮迭代

**关键交付物**：

- 新增 SRE Agent
- 新增 Operations 阶段 + Iteration 阶段
- 工具扩展：monitoring_api、log_query、alert_api、notification
- 事件驱动触发（告警 → 自动创建修复工作流）
- 长期记忆与模式学习
- Operations → Discovery 闭环，形成持续迭代
