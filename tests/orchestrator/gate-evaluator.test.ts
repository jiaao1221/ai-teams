import { describe, it, expect, vi } from "vitest";
import { GateEvaluator } from "@/lib/orchestrator/gate-evaluator";
import type { LLMProvider, ChatRequest, ChatResponse } from "@/lib/llm/types";

function mockJudgeProvider(scores: Array<{ dimension: string; score: number; reason: string }>): LLMProvider {
  return {
    name: "mock",
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    chat: vi.fn(async (_req: ChatRequest): Promise<ChatResponse> => ({
      content: JSON.stringify(scores),
      tokenUsage: { input: 100, output: 50 },
      finishReason: "stop",
    })),
  };
}

const HIGH_SCORES = [
  { dimension: "是否回应了项目目标 (1-5)", score: 4, reason: "Good" },
  { dimension: "需求是否完整且可验证 (1-5)", score: 4, reason: "Clear" },
  { dimension: "用户故事是否覆盖主要场景 (1-5)", score: 4, reason: "OK" },
  { dimension: "约束条件是否明确且合理 (1-5)", score: 4, reason: "Good" },
  { dimension: "优先级划分是否清晰 (1-5)", score: 4, reason: "Clear" },
  { dimension: "成功标准是否可量化 (1-5)", score: 4, reason: "OK" },
];

const LOW_SCORES = [
  { dimension: "是否回应了项目目标 (1-5)", score: 2, reason: "Poor" },
  { dimension: "需求是否完整且可验证 (1-5)", score: 2, reason: "Weak" },
  { dimension: "用户故事是否覆盖主要场景 (1-5)", score: 2, reason: "Bad" },
  { dimension: "约束条件是否明确且合理 (1-5)", score: 2, reason: "Poor" },
  { dimension: "优先级划分是否清晰 (1-5)", score: 2, reason: "Weak" },
  { dimension: "成功标准是否可量化 (1-5)", score: 2, reason: "Bad" },
];

const VALID_DOC = `# Test - 产品设计文档

## 1. 项目概述
### 背景
这是一个测试项目，旨在验证门禁评估系统的功能是否正常工作。该项目涉及多个模块的协同工作。

### 目标
为用户提供高质量的软件产品，确保所有功能都能正常运行。

### 范围
包含用户管理、登录认证、数据展示等核心功能模块。

## 2. 用户故事 / 用例
### 主要角色
- 普通用户：使用系统进行日常操作
- 管理员：管理系统配置和用户权限

### 用户故事（至少2个）
**故事1：**
作为普通用户，我希望能够使用用户名和密码登录系统，以便访问我的个人数据和功能。

**故事2：**
作为管理员，我希望能够管理用户账户和权限，以便维护系统的安全性和可控性。

**故事3：**
作为访客，我希望能够浏览公开内容，以便了解系统的基本功能。

## 3. 功能需求
### 核心功能
- User login with OAuth support
- User management with CRUD operations
- Permission control and role assignment

### 辅助功能
- Avatar upload functionality
- System logging and monitoring

## 4. 非功能性需求
### 性能要求
- 页面加载时间 < 200ms
- 支持并发用户 1000+
- API响应时间 < 100ms

### 安全要求
- 用户数据加密存储
- 支持 OAuth 2.0 登录
- 密码需要符合复杂度要求

### 可用性要求
- 系统可用性 99.9%
- 支持故障自动恢复
- 提供完善的错误提示

### 兼容性要求
- 支持 Chrome/Firefox/Safari 最新两个版本
- 支持移动端浏览器访问

## 5. 技术选型建议
- 前端：React + TypeScript
- 后端：Node.js + Express
- 数据库：PostgreSQL
- 缓存：Redis

## 6. 约束条件
- 开发周期必须在 2 周内完成
- 团队规模限制为 3 人
- 预算限制为 10 万元

## 7. 优先级排序
- P0: 用户登录功能（核心功能，必须完成）
- P1: 用户管理功能（重要功能，影响运营）
- P2: 报表导出功能（增值功能，可延后）

## 8. 成功标准
- 用户登录成功率达到 99% 以上
- 系统响应时间平均在 100ms 以内
- 代码覆盖率达到 80% 以上
- 所有 P0 功能上线且无严重 Bug`;

describe("GateEvaluator", () => {
  it("passes brainstorming->ui_design gate with valid 8-section content", async () => {
    const provider = mockJudgeProvider(HIGH_SCORES);
    const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
    const result = await evaluator.evaluate("brainstorming", "ui_design", VALID_DOC, "Test project");

    expect(result.passed).toBe(true);
    expect(result.average).toBeCloseTo(4.0, 1);
    expect(result.structureErrors).toHaveLength(0);
    expect(result.allApplicableFailed).toBe(false);
  });

  it("fails brainstorming gate when template sections are missing", async () => {
    const provider = mockJudgeProvider(HIGH_SCORES);
    const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
    const result = await evaluator.evaluate(
      "brainstorming", "ui_design",
      "## 1. 项目概述\nonly one section",
      "Test project",
    );

    expect(result.passed).toBe(false);
    expect(result.structureErrors).toContain("缺少「2. 用户故事 / 用例」章节");
    expect(result.structureErrors).toContain("缺少「8. 成功标准」章节");
    expect(result.feedback).toContain("结构检查失败");
  });

  it("reports missing sections 3 through 8", async () => {
    const provider = mockJudgeProvider(HIGH_SCORES);
    const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
    const result = await evaluator.evaluate(
      "brainstorming", "ui_design",
      "## 1. 项目概述\nsome content\n## 2. 用户故事 / 用例\n作为用户，我希望登录，以便使用系统。",
      "Test project",
    );

    expect(result.structureErrors).toContain("缺少「3. 功能需求」章节");
    expect(result.structureErrors).toContain("缺少「4. 非功能性需求」章节");
    expect(result.structureErrors).toContain("缺少「5. 技术选型建议」章节");
    expect(result.structureErrors).toContain("缺少「6. 约束条件」章节");
    expect(result.structureErrors).toContain("缺少「7. 优先级排序」章节");
    expect(result.structureErrors).toContain("缺少「8. 成功标准」章节");
  });

  it("fails when user story format is missing", async () => {
    const provider = mockJudgeProvider(HIGH_SCORES);
    const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
    // Create a doc with bad user story format
    const docBadStories = `# Test - 产品设计文档

## 1. 项目概述
这是一个测试项目的详细描述，包含背景、目标和范围等多个方面的信息，确保内容长度达到要求。

## 2. 用户故事 / 用例
主要角色包括普通用户和管理员。用户故事如下：
故事1：用户需要登录功能来访问系统
故事2：管理员需要管理用户账户

## 3. 功能需求
- 用户登录功能
- 用户管理功能
- 权限控制功能

## 4. 非功能性需求
- 响应时间小于200ms
- 系统可用性99.9%

## 5. 技术选型建议
- React前端
- Node.js后端

## 6. 约束条件
- 2周内完成开发

## 7. 优先级排序
- P0: 用户登录功能
- P1: 用户管理功能
- P2: 报表功能

## 8. 成功标准
- 用户登录成功率99%
- 系统响应时间100ms
- 代码覆盖率80%
- 所有P0功能上线`;
    const result = await evaluator.evaluate("brainstorming", "ui_design", docBadStories, "Test project");

    expect(result.passed).toBe(false);
    expect(result.structureErrors).toContain("用户故事章节缺少「作为...我希望...以便...」格式的故事");
  });

  it("fails when priority markers are missing", async () => {
    const provider = mockJudgeProvider(HIGH_SCORES);
    const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
    const docBadPriority = VALID_DOC.replace(
      /P0:.+\n.+P1:.+\n.+P2:.+/s,
      "- 高优先级\n- 中优先级\n- 低优先级",
    );
    const result = await evaluator.evaluate("brainstorming", "ui_design", docBadPriority, "Test project");

    expect(result.passed).toBe(false);
    expect(result.structureErrors).toContain("优先级章节缺少 P0/P1/P2 标记");
  });

  it("treats tests as non-applicable for brainstorming gates", async () => {
    const provider = mockJudgeProvider(LOW_SCORES);
    const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
    const result = await evaluator.evaluate("brainstorming", "ui_design", "## 1. 项目概述\nminimal", "Test project");

    expect(result.testResult).toBeUndefined();
  });

  it("computes allApplicableFailed=true when all applicable checks fail", async () => {
    const provider = mockJudgeProvider(LOW_SCORES);
    const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
    const result = await evaluator.evaluate("brainstorming", "ui_design", "Just some random text", "Test project");

    expect(result.passed).toBe(false);
    expect(result.allApplicableFailed).toBe(true);
  });

  it("computes allApplicableFailed=false when at least one check passes", async () => {
    const provider = mockJudgeProvider(HIGH_SCORES);
    const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
    // Missing sections (structure fails) but high scores (score passes)
    const result = await evaluator.evaluate("brainstorming", "ui_design", "## 1. 项目概述\nonly one section", "Test project");

    expect(result.passed).toBe(false);
    expect(result.allApplicableFailed).toBe(false);
  });

  it("passes planning->implementing gate with valid plan", async () => {
    const provider = mockJudgeProvider([
      { dimension: "d1", score: 4, reason: "Clear" },
      { dimension: "d2", score: 3, reason: "OK" },
      { dimension: "d3", score: 4, reason: "Good" },
    ]);
    const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
    const result = await evaluator.evaluate(
      "planning", "implementing",
      "# File Structure\nsrc/index.ts\n# Task Breakdown\n1. Setup\n2. Implement\n# Technology Selection\nNode.js + TypeScript",
      "Test project",
    );

    expect(result.passed).toBe(true);
    expect(result.structureErrors).toHaveLength(0);
  });

  it("handles unknown gate spec gracefully", async () => {
    const provider = mockJudgeProvider([]);
    const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
    const result = await evaluator.evaluate(
      "brainstorming" as WorkflowPhase,
      "brainstorming" as WorkflowPhase,
      "content",
      "project",
    );

    expect(result.passed).toBe(true);
    expect(result.allApplicableFailed).toBe(false);
    expect(result.feedback).toBe("No gate spec defined");
  });

  it("handles LLM judge errors gracefully", async () => {
    const provider: LLMProvider = {
      name: "mock",
      chat: vi.fn().mockRejectedValue(new Error("API error")),
    };
    const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
    const result = await evaluator.evaluate(
      "brainstorming", "ui_design",
      VALID_DOC,
      "Test project",
    );

    expect(result.scores).toHaveLength(6);
    expect(result.scores[0].score).toBe(3);
  });

  it("fails when LLM scores are below threshold", async () => {
    const provider = mockJudgeProvider(LOW_SCORES);
    const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
    const result = await evaluator.evaluate("brainstorming", "ui_design", VALID_DOC, "Test project");

    expect(result.passed).toBe(false);
    expect(result.average).toBe(2);
    expect(result.feedback).toContain("质量评分不足");
  });

  describe("detailed_design gate", () => {
    it("passes detailed_design->implementing gate with valid HLD/LLD", async () => {
      const provider = mockJudgeProvider([
        { dimension: "架构设计是否完整", score: 4, reason: "Good" },
        { dimension: "SR/AR 任务分解是否清晰", score: 4, reason: "Clear" },
        { dimension: "依赖关系是否合理", score: 3, reason: "OK" },
      ]);
      const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
      const hldLld = `# HLD 架构设计

## 系统架构图
[High-level diagram]

## 模块划分
- Auth Module
- API Module

# LLD 详细设计

## Auth Module
- validateToken()
- refreshToken()

## SR/AR 任务分解
### SR-001: Setup project
### AR-001: Implement auth
- Dependencies: SR-001
`;
      const result = await evaluator.evaluate("detailed_design", "implementing", hldLld, "Test project");

      expect(result.passed).toBe(true);
      expect(result.structureErrors).toHaveLength(0);
    });

    it("fails detailed_design gate when missing HLD sections", async () => {
      const provider = mockJudgeProvider(HIGH_SCORES);
      const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
      const result = await evaluator.evaluate(
        "detailed_design", "implementing",
        "Just some random text without proper sections",
        "Test project",
      );

      expect(result.passed).toBe(false);
      expect(result.structureErrors).toContain("缺少「HLD 架构设计」章节");
      expect(result.structureErrors).toContain("缺少「LLD 详细设计」章节");
    });

    it("fails detailed_design gate when missing SR/AR tasks", async () => {
      const provider = mockJudgeProvider(HIGH_SCORES);
      const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
      const result = await evaluator.evaluate(
        "detailed_design", "implementing",
        `# HLD 架构设计
## 系统架构

# LLD 详细设计
## 模块设计`,
        "Test project",
      );

      expect(result.passed).toBe(false);
      expect(result.structureErrors).toContain("缺少「SR/AR 任务分解」章节");
    });
  });

  describe("security_audit gate", () => {
    it("passes security_audit gate with clean code", async () => {
      const provider = mockJudgeProvider([
        { dimension: "安全扫描是否通过", score: 5, reason: "No vulnerabilities" },
        { dimension: "依赖漏洞检查", score: 5, reason: "All dependencies secure" },
        { dimension: "密钥泄露检查", score: 5, reason: "No secrets found" },
      ]);
      const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
      const result = await evaluator.evaluate("security_audit", "finishing", "Security scan passed. No issues found.", "Test project");

      expect(result.passed).toBe(true);
    });

    it("fails security_audit when vulnerabilities exist", async () => {
      const provider = mockJudgeProvider([
        { dimension: "安全扫描是否通过", score: 2, reason: "Critical vulnerabilities found" },
        { dimension: "依赖漏洞检查", score: 2, reason: "Outdated dependencies" },
        { dimension: "密钥泄露检查", score: 5, reason: "No secrets found" },
      ]);
      const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
      const result = await evaluator.evaluate("security_audit", "finishing", "Found 3 critical vulnerabilities", "Test project");

      expect(result.passed).toBe(false);
      expect(result.feedback).toContain("质量评分不足");
    });
  });

  describe("test execution and coverage", () => {
    it("requires tests to pass for implementing->finishing gate", async () => {
      const provider = mockJudgeProvider([
        { dimension: "代码是否实现了计划中的功能", score: 4, reason: "Good" },
        { dimension: "是否有明显 bug 或遗漏", score: 4, reason: "Clear" },
      ]);
      const mockSandbox = {
        exec: vi.fn().mockResolvedValue({ stdout: "Tests passed!", exitCode: 0 }),
      };
      const evaluator = new GateEvaluator(provider, "test-model", mockSandbox as unknown as SandboxManager, "proj-1");
      const result = await evaluator.evaluate("implementing", "finishing", "Code implementation complete", "Test project");

      expect(result.passed).toBe(true);
      expect(result.testResult?.passed).toBe(true);
    });

    it("fails implementing->finishing when tests fail", async () => {
      const provider = mockJudgeProvider([
        { dimension: "代码是否实现了计划中的功能", score: 4, reason: "Good" },
        { dimension: "是否有明显 bug 或遗漏", score: 4, reason: "Clear" },
      ]);
      const mockSandbox = {
        exec: vi.fn().mockResolvedValue({ stdout: "FAIL: 3 tests failed", exitCode: 1 }),
      };
      const evaluator = new GateEvaluator(provider, "test-model", mockSandbox as unknown as SandboxManager, "proj-1");
      const result = await evaluator.evaluate("implementing", "finishing", "Code implementation complete", "Test project");

      expect(result.passed).toBe(false);
      expect(result.testResult?.passed).toBe(false);
    });

    it("checks code coverage for finishing gate", async () => {
      const provider = mockJudgeProvider([
        { dimension: "最终产品是否满足原始需求", score: 4, reason: "Good" },
        { dimension: "测试覆盖是否充分", score: 4, reason: "85% coverage" },
      ]);
      const mockSandbox = {
        exec: vi.fn().mockResolvedValue({ stdout: "Coverage: 85%", exitCode: 0 }),
      };
      const evaluator = new GateEvaluator(provider, "test-model", mockSandbox as unknown as SandboxManager, "proj-1");
      const result = await evaluator.evaluate("finishing", "delivery", "## Docker Configuration\nDockerfile\n## Smoke Tests\nHealth check", "Test project");

      expect(result.passed).toBe(true);
      expect(result.coverage).toBeDefined();
    });

    it("fails finishing gate when coverage is too low", async () => {
      const provider = mockJudgeProvider([
        { dimension: "最终产品是否满足原始需求", score: 4, reason: "Good" },
        { dimension: "测试覆盖是否充分", score: 2, reason: "Only 30% coverage" },
      ]);
      const mockSandbox = {
        exec: vi.fn().mockResolvedValue({ stdout: "Coverage: 30%", exitCode: 0 }),
      };
      const evaluator = new GateEvaluator(provider, "test-model", mockSandbox as unknown as SandboxManager, "proj-1");
      const result = await evaluator.evaluate("finishing", "delivery", "## Docker Configuration\nDockerfile\n## Smoke Tests\nHealth check", "Test project");

      expect(result.passed).toBe(false);
    });
  });

  describe("delivery and operations gates", () => {
    it("passes finishing->delivery gate with deployment-ready artifact", async () => {
      const provider = mockJudgeProvider([
        { dimension: "部署配置是否完整", score: 4, reason: "Good" },
        { dimension: "冒烟测试是否通过", score: 4, reason: "Pass" },
      ]);
      const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
      const report = `# Delivery Report
## Docker Configuration
- Dockerfile present
- docker-compose.yml present
## Smoke Tests
- Health check passed
- API tests passed
`;
      const result = await evaluator.evaluate("finishing", "delivery", report, "Test project");

      expect(result.passed).toBe(true);
    });

    it("fails delivery gate when deployment config missing", async () => {
      const provider = mockJudgeProvider([
        { dimension: "部署配置是否完整", score: 2, reason: "Missing Dockerfile" },
        { dimension: "冒烟测试是否通过", score: 4, reason: "Pass" },
      ]);
      const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
      const result = await evaluator.evaluate("finishing", "delivery", "Just text", "Test project");

      expect(result.passed).toBe(false);
      expect(result.structureErrors.length).toBeGreaterThan(0);
    });

    it("passes delivery->operations gate with monitoring setup", async () => {
      const provider = mockJudgeProvider([
        { dimension: "监控配置是否完整", score: 4, reason: "Good" },
        { dimension: "告警规则是否合理", score: 4, reason: "Clear" },
      ]);
      const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
      const report = `# Operations Report
## Monitoring
- Prometheus configured
- Grafana dashboards
## Alerting
- PagerDuty integration
- SLO alerts configured
`;
      const result = await evaluator.evaluate("delivery", "operations", report, "Test project");

      expect(result.passed).toBe(true);
    });
  });
});
