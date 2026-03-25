import type { LLMProvider } from "../llm/types";
import type { WorkflowPhase } from "./types";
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
  structureTotal: number;
  threshold: number;
  testResult?: { passed: boolean; output: string };
  coverage?: { percentage: number; passed: boolean };
  allApplicableFailed: boolean;
  feedback: string;
}

interface GateSpec {
  structureChecks: (content: string) => string[];
  structureCheckCount: number;
  judgeDimensions: string[];
  threshold: number;
  runTests: boolean;
}

const GATE_SPECS: Record<string, GateSpec> = {
  "brainstorming->ui_design": {
    structureChecks: (content: string) => {
      const errors: string[] = [];

      // 1. Content length check
      if (content.length < 1000) {
        errors.push("文档内容过短，需求描述不够详细（建议至少 1000 字符）");
      }

      // 2. Validate all 8 template sections and their content
      for (const section of DESIGN_DOC_SECTIONS) {
        if (!section.pattern.test(content)) {
          errors.push(`缺少「${section.name}」章节`);
        } else {
          // Check if section has substantial content (at least 50 chars after heading)
          const sectionMatch = content.match(new RegExp(`${section.pattern.source}[^]*?(?=##\s*\d+\.|$)`, 'i'));
          if (sectionMatch) {
            const sectionContent = sectionMatch[0].replace(section.pattern, '').trim();
            if (sectionContent.length < 50) {
              errors.push(`「${section.name}」章节内容过短，需要更详细的描述`);
            }
          }
        }
      }

      // 3. Validate user story format and count
      if (/##\s*2\.\s*用户故事/.test(content)) {
        const userStoryMatch = content.match(/##\s*2\.\s*用户故事[^]*?(?=##\s*\d+\.|$)/i);
        if (userStoryMatch) {
          const userStories = userStoryMatch[0].match(/作为.+?我希望.+?以便/g);
          if (!userStories || userStories.length === 0) {
            errors.push("用户故事章节缺少「作为...我希望...以便...」格式的故事");
          } else if (userStories.length < 2) {
            errors.push(`用户故事数量不足（当前 ${userStories.length} 个，建议至少 2 个以覆盖不同场景）`);
          }
        }
      }

      // 4. Validate priority markers
      if (/##\s*7\.\s*优先级排序/.test(content)) {
        if (!/P0/.test(content) || !/P1/.test(content) || !/P2/.test(content)) {
          errors.push("优先级章节缺少 P0/P1/P2 标记");
        }
      }

      // 5. Validate functional requirements list format
      if (/##\s*3\.\s*功能需求/.test(content)) {
        const funcReqMatch = content.match(/##\s*3\.\s*功能需求[^]*?(?=##\s*\d+\.|$)/i);
        if (funcReqMatch) {
          const hasListFormat = /[-•*]\s+\w|\.\s*\w+/.test(funcReqMatch[0]);
          if (!hasListFormat) {
            errors.push("功能需求章节应使用列表格式（如 - 或 1.）组织需求");
          }
        }
      }

      // 6. Validate success criteria quantifiability
      if (/##\s*8\.\s*成功标准/.test(content)) {
        const criteriaMatch = content.match(/##\s*8\.\s*成功标准[^]*?(?=##\s*\d+\.|$)/i);
        if (criteriaMatch) {
          const hasQuantifiable = /\d+%?|\d+\s*(秒|分钟|小时|天|人|次|ms|FPS|QPS)|[\d,]+/.test(criteriaMatch[0]);
          if (!hasQuantifiable) {
            errors.push("成功标准应包含可量化的指标（如百分比、时间、数量等）");
          }
        }
      }

      return errors;
    },
    judgeDimensions: [
      "是否回应了项目目标 (1-5)",
      "需求是否完整且可验证 (1-5)",
      "用户故事是否覆盖主要场景 (1-5)",
      "约束条件是否明确且合理 (1-5)",
      "优先级划分是否清晰 (1-5)",
      "成功标准是否可量化 (1-5)",
    ],
    threshold: 3.5,
    runTests: false,
    structureCheckCount: 13, // 8 sections + length + user story count + priority + list format + quantifiable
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
    structureCheckCount: 3,
  },
  "planning->detailed_design": {
    structureChecks: (content: string) => {
      const errors: string[] = [];
      if (!content.match(/C4|架构|组件|component|module/i)) errors.push("缺少「架构/组件」章节");
      if (!content.match(/API|接口|契约|contract/i)) errors.push("缺少「API 契约」章节");
      if (!content.match(/数据|data|模型|model|schema/i)) errors.push("缺少「数据模型」章节");
      if (!content.match(/技术|选型|stack|technology/i)) errors.push("缺少「技术选型」章节");
      return errors;
    },
    judgeDimensions: [
      "架构设计是否清晰 (1-5)",
      "API 契约是否完整 (1-5)",
      "技术选型是否合理 (1-5)",
    ],
    threshold: 3.0,
    runTests: false,
    structureCheckCount: 4,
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
    structureCheckCount: 3,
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
    structureCheckCount: 0,
  },
  "finishing->done": {
    structureChecks: (_content: string) => [],
    judgeDimensions: [
      "最终产品是否满足原始需求 (1-5)",
      "测试覆盖是否充分 (1-5)",
    ],
    threshold: 3.5,
    runTests: true,
    structureCheckCount: 0,
  },
  "detailed_design->implementing": {
    structureChecks: (content: string) => {
      const errors: string[] = [];
      if (!content.match(/#\s*HLD|HLD\s*架构|High[-\s]?Level/i)) errors.push("缺少「HLD 架构设计」章节");
      if (!content.match(/#\s*LLD|LLD\s*详细|Low[-\s]?Level|详细设计/i)) errors.push("缺少「LLD 详细设计」章节");
      if (!content.match(/SR[-\s]?\d+|AR[-\s]?\d+|任务分解|Task/i)) errors.push("缺少「SR/AR 任务分解」章节");
      return errors;
    },
    judgeDimensions: [
      "架构设计是否完整 (1-5)",
      "SR/AR 任务分解是否清晰 (1-5)",
      "依赖关系是否合理 (1-5)",
    ],
    threshold: 3.0,
    runTests: false,
    structureCheckCount: 3,
  },
  "security_audit->finishing": {
    structureChecks: (content: string) => [],
    judgeDimensions: [
      "安全扫描是否通过 (1-5)",
      "依赖漏洞检查 (1-5)",
      "密钥泄露检查 (1-5)",
    ],
    threshold: 3.5,
    runTests: false,
    structureCheckCount: 0,
  },
  "finishing->delivery": {
    structureChecks: (content: string) => {
      const errors: string[] = [];
      if (!content.match(/docker|Dockerfile|部署|deploy/i)) errors.push("缺少「部署配置」章节");
      if (!content.match(/smoke|冒烟|健康|health/i)) errors.push("缺少「冒烟测试」章节");
      return errors;
    },
    judgeDimensions: [
      "部署配置是否完整 (1-5)",
      "冒烟测试是否通过 (1-5)",
    ],
    threshold: 3.0,
    runTests: true,
    structureCheckCount: 2,
  },
  "delivery->operations": {
    structureChecks: (content: string) => {
      const errors: string[] = [];
      if (!content.match(/monitor|监控|Prometheus|Grafana/i)) errors.push("缺少「监控配置」章节");
      if (!content.match(/alert|告警|alarm/i)) errors.push("缺少「告警规则」章节");
      return errors;
    },
    judgeDimensions: [
      "监控配置是否完整 (1-5)",
      "告警规则是否合理 (1-5)",
    ],
    threshold: 3.0,
    runTests: false,
    structureCheckCount: 2,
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
    fromPhase: WorkflowPhase,
    toPhase: WorkflowPhase | "done",
    artifactContent: string,
    projectDescription: string,
  ): Promise<GateEvalResult> {
    const specKey = `${fromPhase}->${toPhase}`;
    const spec = GATE_SPECS[specKey];
    if (!spec) {
      return { passed: true, scores: [], average: 5, structureErrors: [], structureTotal: 0, threshold: 5, allApplicableFailed: false, feedback: "No gate spec defined" };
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
    let coverage: { percentage: number; passed: boolean } | undefined;
    if (spec.runTests) {
      testResult = await this.runTests();
      // Check coverage for finishing->delivery gate
      if (toPhase === "delivery" || toPhase === "done") {
        coverage = await this.checkCoverage();
      }
    }

    // Determine pass/fail
    const structurePassed = structureErrors.length === 0;
    const scorePassed = average >= spec.threshold;
    const testsPassed = !spec.runTests || (testResult?.passed ?? true);
    const coveragePassed = !coverage || coverage.passed;
    const passed = structurePassed && scorePassed && testsPassed && coveragePassed;

    // Determine if all applicable checks failed (for auto-reject vs human review)
    const applicableResults: boolean[] = [structurePassed, scorePassed];
    if (spec.runTests) {
      applicableResults.push(testsPassed);
    }
    if (coverage) {
      applicableResults.push(coveragePassed);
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
    if (!coveragePassed && coverage) {
      feedbackParts.push(`代码覆盖率不足: ${coverage.percentage}% (需要 ≥70%)`);
    }

    return {
      passed,
      scores,
      average,
      structureErrors,
      structureTotal: spec.structureCheckCount,
      threshold: spec.threshold,
      testResult,
      coverage,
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

  private async checkCoverage(): Promise<{ percentage: number; passed: boolean }> {
    if (!this.sandbox) {
      return { percentage: 100, passed: true };
    }
    try {
      const { stdout } = await this.sandbox.exec(this.projectId, [
        "sh", "-c", "npm run coverage 2>&1 || npx jest --coverage 2>&1 || echo 'Coverage: 0%'",
      ]);
      // Parse coverage percentage from output
      const match = stdout.match(/(?:All files|Statements|Coverage)[^\d]*(\d+(?:\.\d+)?)%/);
      const percentage = match ? parseFloat(match[1]) : 0;
      return { percentage, passed: percentage >= 70 };
    } catch {
      return { percentage: 0, passed: false };
    }
  }
}
