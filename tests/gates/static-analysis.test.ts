import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  StaticAnalysisRunner,
  ESLintResult,
  TypeScriptResult,
  StaticAnalysisReport,
} from '@/lib/gates/static-analysis-runner';

describe('StaticAnalysisRunner', () => {
  let runner: StaticAnalysisRunner;

  beforeEach(() => {
    runner = new StaticAnalysisRunner();
  });

  describe('ESLint analysis', () => {
    it('should parse ESLint JSON output', () => {
      const eslintOutput = [
        {
          filePath: '/src/test.ts',
          messages: [
            { line: 1, column: 1, severity: 2, message: 'Missing semicolon', ruleId: 'semi' },
            { line: 5, column: 10, severity: 1, message: 'Unused var', ruleId: 'no-unused-vars' },
          ],
          errorCount: 1,
          warningCount: 1,
        },
      ];

      const result = runner.parseESLintResults(eslintOutput);

      expect(result.errors).toHaveLength(1);
      expect(result.warnings).toHaveLength(1);
      expect(result.totalErrors).toBe(1);
      expect(result.totalWarnings).toBe(1);
    });

    it('should categorize issues by severity', () => {
      const eslintOutput = [
        {
          filePath: '/src/test.ts',
          messages: [
            { line: 1, column: 1, severity: 2, message: 'Error', ruleId: 'error-rule' },
            { line: 2, column: 1, severity: 1, message: 'Warning', ruleId: 'warn-rule' },
          ],
          errorCount: 1,
          warningCount: 1,
        },
      ];

      const result = runner.parseESLintResults(eslintOutput);

      expect(result.errors[0].severity).toBe('error');
      expect(result.warnings[0].severity).toBe('warning');
    });

    it('should handle empty ESLint results', () => {
      const result = runner.parseESLintResults([]);

      expect(result.errors).toHaveLength(0);
      expect(result.warnings).toHaveLength(0);
      expect(result.totalErrors).toBe(0);
      expect(result.totalWarnings).toBe(0);
    });
  });

  describe('TypeScript analysis', () => {
    it('should parse TypeScript compiler output', () => {
      const tscOutput = `src/test.ts(5,10): error TS2345: Argument of type 'string' is not assignable to parameter of type 'number'.
src/test.ts(10,5): error TS2322: Type 'number' is not assignable to type 'string'.`;

      const result = runner.parseTypeScriptOutput(tscOutput);

      expect(result.errors).toHaveLength(2);
      expect(result.errors[0].code).toBe('TS2345');
      expect(result.errors[0].line).toBe(5);
    });

    it('should handle no TypeScript errors', () => {
      const result = runner.parseTypeScriptOutput('');

      expect(result.errors).toHaveLength(0);
      expect(result.hasErrors).toBe(false);
    });

    it('should categorize TypeScript diagnostics', () => {
      const tscOutput = `src/test.ts(1,1): error TS1234: Some error.
src/test.ts(2,1): warning TS5678: Some warning.`;

      const result = runner.parseTypeScriptOutput(tscOutput);

      expect(result.errors[0].category).toBe('error');
      // Warnings from tsc are still treated as errors for our purposes
    });
  });

  describe('quality metrics calculation', () => {
    it('should calculate code quality score', () => {
      const eslintResult: ESLintResult = {
        errors: [{ file: 'a.ts', line: 1, message: 'Error', severity: 'error', ruleId: 'rule1' }],
        warnings: [],
        totalErrors: 1,
        totalWarnings: 0,
      };

      const tsResult: TypeScriptResult = {
        errors: [],
        hasErrors: false,
      };

      const score = runner.calculateQualityScore(eslintResult, tsResult, 1000);

      expect(score).toBeLessThan(100);
      expect(score).toBeGreaterThan(0);
    });

    it('should give perfect score for clean code', () => {
      const eslintResult: ESLintResult = {
        errors: [],
        warnings: [],
        totalErrors: 0,
        totalWarnings: 0,
      };

      const tsResult: TypeScriptResult = {
        errors: [],
        hasErrors: false,
      };

      const score = runner.calculateQualityScore(eslintResult, tsResult, 1000);

      expect(score).toBe(100);
    });

    it('should penalize errors more than warnings', () => {
      const withErrors = runner.calculateQualityScore(
        { errors: [{ file: '', line: 1, message: '', severity: 'error', ruleId: '' }], warnings: [], totalErrors: 1, totalWarnings: 0 },
        { errors: [], hasErrors: false },
        100
      );

      const withWarnings = runner.calculateQualityScore(
        { errors: [], warnings: [{ file: '', line: 1, message: '', severity: 'warning', ruleId: '' }], totalErrors: 0, totalWarnings: 1 },
        { errors: [], hasErrors: false },
        100
      );

      expect(withErrors).toBeLessThan(withWarnings);
    });
  });

  describe('report generation', () => {
    it('should generate comprehensive report', () => {
      const report = runner.generateReport({
        eslint: {
          errors: [],
          warnings: [],
          totalErrors: 0,
          totalWarnings: 0,
        },
        typescript: {
          errors: [],
          hasErrors: false,
        },
        qualityScore: 95,
        fileCount: 10,
        lineCount: 500,
      });

      expect(report.passed).toBe(true);
      expect(report.qualityScore).toBe(95);
      expect(report.summary).toContain('files');
    });

    it('should fail report when errors exist', () => {
      const report = runner.generateReport({
        eslint: {
          errors: [{ file: 'test.ts', line: 1, message: 'Error', severity: 'error', ruleId: 'rule' }],
          warnings: [],
          totalErrors: 1,
          totalWarnings: 0,
        },
        typescript: {
          errors: [],
          hasErrors: false,
        },
        qualityScore: 50,
        fileCount: 5,
        lineCount: 200,
      });

      expect(report.passed).toBe(false);
      expect(report.criticalIssues).toBeGreaterThan(0);
    });

    it('should categorize issues', () => {
      const report = runner.generateReport({
        eslint: {
          errors: [
            { file: 'a.ts', line: 1, message: '', severity: 'error', ruleId: 'security/no-eval' },
            { file: 'b.ts', line: 2, message: '', severity: 'error', ruleId: '@typescript-eslint/any' },
          ],
          warnings: [{ file: 'c.ts', line: 3, message: '', severity: 'warning', ruleId: 'console' }],
          totalErrors: 2,
          totalWarnings: 1,
        },
        typescript: {
          errors: [{ file: 'd.ts', line: 4, message: 'Type error', code: 'TS2345', category: 'error' }],
          hasErrors: true,
        },
        qualityScore: 70,
        fileCount: 10,
        lineCount: 500,
      });

      expect(report.categories.security).toBeGreaterThan(0);
      expect(report.categories.typeSafety).toBeGreaterThan(0);
      expect(report.categories.style).toBeGreaterThan(0);
    });
  });

  describe('threshold enforcement', () => {
    it('should pass when under error threshold', () => {
      const result = runner.checkThresholds(
        { totalErrors: 2, totalWarnings: 10, errors: [], warnings: [] },
        { maxErrors: 5, maxWarnings: 20, minQualityScore: 50 }
      );

      expect(result.passed).toBe(true);
    });

    it('should fail when exceeding error threshold', () => {
      const result = runner.checkThresholds(
        { totalErrors: 10, totalWarnings: 5, errors: [], warnings: [] },
        { maxErrors: 5, maxWarnings: 20, minQualityScore: 50 }
      );

      expect(result.passed).toBe(false);
      expect(result.reasons[0]).toContain('Too many errors');
    });

    it('should fail when quality score too low', () => {
      const result = runner.checkThresholds(
        { totalErrors: 0, totalWarnings: 0, errors: [], warnings: [] },
        { maxErrors: 5, maxWarnings: 20, minQualityScore: 80 },
        60 // actual quality score
      );

      expect(result.passed).toBe(false);
      expect(result.reasons[0]).toContain('Quality score too low');
    });
  });

  describe('integration with structure checker', () => {
    it('should combine structure and static analysis', () => {
      const structureResult = {
        score: 90,
        violations: [{ type: 'naming', message: 'Bad name', line: 1 }],
      };

      const staticResult = {
        eslint: { errors: [], warnings: [], totalErrors: 0, totalWarnings: 0 },
        typescript: { errors: [], hasErrors: false },
        qualityScore: 95,
        fileCount: 5,
        lineCount: 200,
      };

      const combined = runner.combineResults(structureResult, staticResult);

      expect(combined.overallScore).toBeLessThan(100);
      expect(combined.structureIssues).toHaveLength(1);
      expect(combined.staticIssues).toHaveLength(0);
    });
  });
});
