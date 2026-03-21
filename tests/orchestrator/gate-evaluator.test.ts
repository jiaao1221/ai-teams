import { describe, it, expect, vi } from "vitest";
import { GateEvaluator } from "@/lib/orchestrator/gate-evaluator";
import type { LLMProvider, ChatRequest, ChatResponse } from "@/lib/llm/types";

function mockJudgeProvider(scores: Array<{ dimension: string; score: number; reason: string }>): LLMProvider {
  return {
    name: "mock",
    chat: vi.fn(async (_req: ChatRequest): Promise<ChatResponse> => ({
      content: JSON.stringify(scores),
      tokenUsage: { input: 100, output: 50 },
      finishReason: "stop",
    })),
  };
}

const HIGH_SCORES = [
  { dimension: "是否回应了项目目标", score: 4, reason: "Good" },
  { dimension: "需求是否可测试", score: 4, reason: "Clear" },
  { dimension: "约束是否明确", score: 3, reason: "OK" },
];

const LOW_SCORES = [
  { dimension: "d1", score: 2, reason: "Poor" },
  { dimension: "d2", score: 2, reason: "Weak" },
  { dimension: "d3", score: 2, reason: "Bad" },
];

const VALID_DOC = `# Test - 产品设计文档

## 1. 项目概述
这是一个测试项目

## 2. 用户故事 / 用例
- 作为用户，我希望能够登录，以便访问系统

## 3. 功能需求
- 用户登录

## 4. 非功能性需求
- 响应时间 < 200ms

## 5. 技术选型建议
- React + Node.js

## 6. 约束条件
- 必须在 2 周内完成

## 7. 优先级排序
- P0: 登录功能
- P1: 用户管理
- P2: 报表导出

## 8. 成功标准
- 所有 P0 功能上线`;

describe("GateEvaluator", () => {
  it("passes brainstorming->ui_design gate with valid 8-section content", async () => {
    const provider = mockJudgeProvider(HIGH_SCORES);
    const evaluator = new GateEvaluator(provider, "test-model", null, "proj-1");
    const result = await evaluator.evaluate("brainstorming", "ui_design", VALID_DOC, "Test project");

    expect(result.passed).toBe(true);
    expect(result.average).toBeCloseTo(3.67, 1);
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
    const docBadStories = VALID_DOC.replace(
      "作为用户，我希望能够登录，以便访问系统",
      "用户需要登录功能",
    );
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
      "brainstorming" as any,
      "brainstorming" as any,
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

    expect(result.scores).toHaveLength(3);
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
});
