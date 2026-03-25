export interface ESLintIssue {
  file: string;
  line: number;
  column?: number;
  message: string;
  severity: 'error' | 'warning';
  ruleId: string;
}

export interface ESLintResult {
  errors: ESLintIssue[];
  warnings: ESLintIssue[];
  totalErrors: number;
  totalWarnings: number;
}

export interface TypeScriptError {
  file: string;
  line: number;
  column: number;
  message: string;
  code: string;
  category: 'error' | 'warning' | 'suggestion';
}

export interface TypeScriptResult {
  errors: TypeScriptError[];
  hasErrors: boolean;
}

export interface StaticAnalysisInput {
  eslint: ESLintResult;
  typescript: TypeScriptResult;
  qualityScore: number;
  fileCount: number;
  lineCount: number;
}

export interface StaticAnalysisReport {
  passed: boolean;
  qualityScore: number;
  criticalIssues: number;
  summary: string;
  categories: {
    security: number;
    typeSafety: number;
    style: number;
    performance: number;
  };
}

export interface ThresholdConfig {
  maxErrors: number;
  maxWarnings: number;
  minQualityScore: number;
}

export interface ThresholdResult {
  passed: boolean;
  reasons: string[];
}

export interface CombinedResult {
  overallScore: number;
  structureIssues: Array<{ type: string; message: string; line?: number }>;
  staticIssues: ESLintIssue[];
  passed: boolean;
}

// Raw ESLint JSON output format
interface RawESLintResult {
  filePath: string;
  messages: Array<{
    line: number;
    column: number;
    severity: 1 | 2;
    message: string;
    ruleId: string;
  }>;
  errorCount: number;
  warningCount: number;
}

export class StaticAnalysisRunner {
  /**
   * Parse ESLint JSON output into structured format
   */
  parseESLintResults(rawResults: RawESLintResult[]): ESLintResult {
    const errors: ESLintIssue[] = [];
    const warnings: ESLintIssue[] = [];

    for (const fileResult of rawResults) {
      for (const message of fileResult.messages) {
        const issue: ESLintIssue = {
          file: fileResult.filePath,
          line: message.line,
          column: message.column,
          message: message.message,
          severity: message.severity === 2 ? 'error' : 'warning',
          ruleId: message.ruleId,
        };

        if (message.severity === 2) {
          errors.push(issue);
        } else {
          warnings.push(issue);
        }
      }
    }

    return {
      errors,
      warnings,
      totalErrors: errors.length,
      totalWarnings: warnings.length,
    };
  }

  /**
   * Parse TypeScript compiler output
   */
  parseTypeScriptOutput(output: string): TypeScriptResult {
    const errors: TypeScriptError[] = [];

    // Parse TypeScript error format: file(line,column): error TScode: message
    const errorRegex = /(.+)\((\d+),(\d+)\):\s*(\w+)\s+(TS\d+):\s*(.+)/g;

    let match;
    while ((match = errorRegex.exec(output)) !== null) {
      const [, file, line, column, category, code, message] = match;
      errors.push({
        file: file.trim(),
        line: parseInt(line, 10),
        column: parseInt(column, 10),
        message: message.trim(),
        code,
        category: category.toLowerCase() as 'error' | 'warning' | 'suggestion',
      });
    }

    return {
      errors,
      hasErrors: errors.length > 0,
    };
  }

  /**
   * Calculate overall code quality score
   */
  calculateQualityScore(
    eslintResult: ESLintResult,
    tsResult: TypeScriptResult,
    totalLines: number
  ): number {
    if (totalLines === 0) return 100;

    // Start with perfect score
    let score = 100;

    // Deduct for errors (10 points each, max 50)
    const errorDeduction = Math.min(50, eslintResult.totalErrors * 10);
    score -= errorDeduction;

    // Deduct for TypeScript errors (10 points each, max 30)
    const tsDeduction = Math.min(30, tsResult.errors.length * 10);
    score -= tsDeduction;

    // Deduct for warnings (2 points each, max 20)
    const warningDeduction = Math.min(20, eslintResult.totalWarnings * 2);
    score -= warningDeduction;

    return Math.max(0, score);
  }

  /**
   * Generate comprehensive analysis report
   */
  generateReport(input: StaticAnalysisInput): StaticAnalysisReport {
    const criticalIssues = input.eslint.totalErrors + input.typescript.errors.length;

    // Categorize issues
    const categories = {
      security: 0,
      typeSafety: 0,
      style: 0,
      performance: 0,
    };

    for (const error of input.eslint.errors) {
      if (error.ruleId.includes('security')) {
        categories.security++;
      } else if (error.ruleId.includes('@typescript-eslint') || error.ruleId.includes('typescript')) {
        categories.typeSafety++;
      } else if (error.ruleId.includes('perf')) {
        categories.performance++;
      } else {
        categories.style++;
      }
    }

    for (const error of input.typescript.errors) {
      categories.typeSafety++;
    }

    // Add warnings to style category
    categories.style += input.eslint.totalWarnings;

    const passed = criticalIssues === 0 && input.qualityScore >= 70;

    return {
      passed,
      qualityScore: input.qualityScore,
      criticalIssues,
      summary: `Analyzed ${input.fileCount} files (${input.lineCount} lines). Found ${criticalIssues} critical issues and ${input.eslint.totalWarnings} warnings.`,
      categories,
    };
  }

  /**
   * Check if analysis meets thresholds
   */
  checkThresholds(
    eslintResult: ESLintResult,
    thresholds: ThresholdConfig,
    qualityScore?: number
  ): ThresholdResult {
    const reasons: string[] = [];

    if (eslintResult.totalErrors > thresholds.maxErrors) {
      reasons.push(`Too many errors: ${eslintResult.totalErrors} (max ${thresholds.maxErrors})`);
    }

    if (eslintResult.totalWarnings > thresholds.maxWarnings) {
      reasons.push(`Too many warnings: ${eslintResult.totalWarnings} (max ${thresholds.maxWarnings})`);
    }

    if (qualityScore !== undefined && qualityScore < thresholds.minQualityScore) {
      reasons.push(`Quality score too low: ${qualityScore} (min ${thresholds.minQualityScore})`);
    }

    return {
      passed: reasons.length === 0,
      reasons,
    };
  }

  /**
   * Combine structure checker and static analysis results
   */
  combineResults(
    structureResult: { score: number; violations: Array<{ type: string; message: string; line?: number }> },
    staticResult: StaticAnalysisInput
  ): CombinedResult {
    // Calculate weighted overall score
    const structureWeight = 0.3;
    const staticWeight = 0.7;

    const overallScore = Math.round(
      structureResult.score * structureWeight +
      staticResult.qualityScore * staticWeight
    );

    const criticalIssues =
      staticResult.eslint.totalErrors +
      staticResult.typescript.errors.length;

    return {
      overallScore,
      structureIssues: structureResult.violations,
      staticIssues: staticResult.eslint.errors,
      passed: overallScore >= 70 && criticalIssues === 0,
    };
  }
}
