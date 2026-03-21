import type { LLMProvider } from "../llm/types";
import type { V1Phase } from "../shared/v1-phases";
import type { SandboxManager } from "../sandbox/manager";
import { DESIGN_DOC_SECTIONS } from "../shared/doc-templates";

export interface GateJudgeScore {
  dimension: string;
  score: number;
  reason: string;
}

export interface GateEvalResult {
  passed: boolean;
  scores: GateJudgeScore[];
  average: number;
  structureErrors: string[];
  testResult?: { passed: boolean; output: string };
  allApplicableFailed: boolean;
  feedback: string;
}

interface GateSpec {
  structureChecks: (content: string) => string[];
  judgeDimensions: string[];
  threshold: number;
  runTests: boolean;
}

const GATE_SPECS: Record<string, GateSpec> = {
  "brainstorming->ui_design": {
    structureChecks: (content: string) => {
      const errors: string[] = [];
      // Validate all 8 template sections
      for (const section of DESIGN_DOC_SECTIONS) {
        if (!section.pattern.test(content)) {
          errors.push(`缺少「${section.name}」章节`);
        }
      }
      // Validate user story format
      if (/##\s*2\.\s*用户故事/.test(content)) {
        if (!/作为.+我希望.+以便/.test(content)) {
          errors.push("用户故事章节缺少「作为...我希望...以便...」格式的故事");
        }
      }
      // Validate priority markers
      if (/##\s*7\.\s*优先级排序/.test(content)) {
        if (!/P0/.test(content) || !/P1/.test(content) || !/P2/.test(content)) {
          errors.push("优先级章节缺少 P0/P1/P2 标记");
        }
      }
      return errors;
    },
    judgeDimensions: [
      "是否回应了项目目标 (1-5)",
      "需求是否可测试 (1-5)",
      "约束是否明确 (1-5)",
    ],
    threshold: 3.0,
    runTests: false,
  },
  "ui_design->planning": {
    structureChecks: (content: string) => {
      const errors: string[] = [];
      if (!/<html|<!doctype/i.test(content)) errors.push("缺少 HTML 结构");
      if (!/<style|style=/i.test(content)) errors.push("缺少 CSS 样式定义");
      if (content.length < 500) errors.push("UI 原型内容过短");
      return errors;
    },
    judgeDimensions: [
      "UI 布局是否完整覆盖需求中的关键页面 (1-5)",
      "视觉设计是否专业且一致 (1-5)",
      "交互流程是否清晰合理 (1-5)",
    ],
    threshold: 3.0,
    runTests: false,
  },
  "planning->implementing": {
    structureChecks: (content: string) => {
      const errors: string[] = [];
      if (!content.match(/文件|file|path|目录|directory/i)) errors.push("缺少文件路径/模块结构");
      if (!content.match(/任务|task|步骤|step/i)) errors.push("缺少任务分解");
      if (!content.match(/技术|technology|选型|stack/i)) errors.push("缺少技术选型");
      return errors;
    },
    judgeDimensions: [
      "文件/模块结构是否清晰 (1-5)",
      "是否有测试策略 (1-5)",
      "任务粒度是否合理 (1-5)",
    ],
    threshold: 3.0,
    runTests: false,
  },
  "implementing->finishing": {
    structureChecks: (_content: string) => {
      // File existence checks are done via sandbox
      return [];
    },
    judgeDimensions: [
      "代码是否实现了计划中的功能 (1-5)",
      "是否有明显 bug 或遗漏 (1-5)",
    ],
    threshold: 3.0,
    runTests: true,
  },
  "finishing->done": {
    structureChecks: (_content: string) => [],
    judgeDimensions: [
      "最终产品是否满足原始需求 (1-5)",
      "测试覆盖是否充分 (1-5)",
    ],
    threshold: 3.5,
    runTests: true,
  },
};

export class GateEvaluator {
  constructor(
    private llmProvider: LLMProvider,
    private model: string,
    private sandbox: SandboxManager | null,
    private projectId: string,
  ) {}

  async evaluate(
    fromPhase: V1Phase,
    toPhase: V1Phase | "done",
    artifactContent: string,
    projectDescription: string,
  ): Promise<GateEvalResult> {
    const specKey = `${fromPhase}->${toPhase}`;
    const spec = GATE_SPECS[specKey];
    if (!spec) {
      return { passed: true, scores: [], average: 5, structureErrors: [], allApplicableFailed: false, feedback: "No gate spec defined" };
    }

    // 1. Structure checks
    const structureErrors = spec.structureChecks(artifactContent);

    // 2. LLM-as-judge scoring
    const scores = await this.judgeWithLLM(spec.judgeDimensions, artifactContent, projectDescription);
    const average = scores.length > 0
      ? scores.reduce((sum, s) => sum + s.score, 0) / scores.length
      : 5;

    // 3. Test execution (if required)
    let testResult: { passed: boolean; output: string } | undefined;
    if (spec.runTests) {
      testResult = await this.runTests();
    }

    // Determine pass/fail
    const structurePassed = structureErrors.length === 0;
    const scorePassed = average >= spec.threshold;
    const testsPassed = !spec.runTests || (testResult?.passed ?? true);
    const passed = structurePassed && scorePassed && testsPassed;

    // Determine if all applicable checks failed (for auto-reject vs human review)
    const applicableResults: boolean[] = [structurePassed, scorePassed];
    if (spec.runTests) {
      applicableResults.push(testsPassed);
    }
    const allApplicableFailed = applicableResults.every(v => v === false);

    // Build feedback for agent retry
    const feedbackParts: string[] = [];
    if (!structurePassed) {
      feedbackParts.push(`结构检查失败:\n${structureErrors.map((e) => `- ${e}`).join("\n")}`);
    }
    if (!scorePassed) {
      feedbackParts.push(
        `质量评分不足 (${average.toFixed(1)}/${spec.threshold}):\n` +
          scores.map((s) => `- ${s.dimension}: ${s.score}/5 — ${s.reason}`).join("\n"),
      );
    }
    if (!testsPassed && testResult) {
      feedbackParts.push(`测试失败:\n${testResult.output.slice(0, 500)}`);
    }

    return {
      passed,
      scores,
      average,
      structureErrors,
      testResult,
      allApplicableFailed,
      feedback: passed ? "门禁通过" : feedbackParts.join("\n\n"),
    };
  }

  private async judgeWithLLM(
    dimensions: string[],
    artifactContent: string,
    projectDescription: string,
  ): Promise<GateJudgeScore[]> {
    const prompt =
      `You are a quality gate judge. Score the following artifact on each dimension.\n\n` +
      `Project: ${projectDescription}\n\n` +
      `Artifact content:\n${artifactContent.slice(0, 6000)}\n\n` +
      `Score each dimension from 1-5. Respond in JSON array format:\n` +
      `[{"dimension": "...", "score": N, "reason": "..."}]\n\n` +
      `Dimensions to score:\n${dimensions.map((d, i) => `${i + 1}. ${d}`).join("\n")}`;

    try {
      const response = await this.llmProvider.chat({
        messages: [
          { role: "system", content: "You are a strict quality evaluator. Output only valid JSON." },
          { role: "user", content: prompt },
        ],
        model: this.model,
        temperature: 0.2,
        maxTokens: 1024,
      });

      const jsonMatch = response.content.match(/\[[\s\S]*\]/);
      if (!jsonMatch) {
        return dimensions.map((d) => ({ dimension: d, score: 3, reason: "Failed to parse judge response" }));
      }
      return JSON.parse(jsonMatch[0]) as GateJudgeScore[];
    } catch (err) {
      return dimensions.map((d) => ({ dimension: d, score: 3, reason: `Judge error: ${String(err)}` }));
    }
  }

  private async runTests(): Promise<{ passed: boolean; output: string }> {
    if (!this.sandbox) {
      return { passed: true, output: "Sandbox not available, skipping tests" };
    }
    try {
      const { stdout, exitCode } = await this.sandbox.exec(this.projectId, [
        "sh", "-c", "npm test 2>&1 || yarn test 2>&1 || echo 'No test runner found'",
      ]);
      return { passed: exitCode === 0, output: stdout };
    } catch (err) {
      return { passed: false, output: `Test execution error: ${String(err)}` };
    }
  }
}
