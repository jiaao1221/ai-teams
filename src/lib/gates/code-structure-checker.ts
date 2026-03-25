export interface StructureRule {
  type: 'naming' | 'import' | 'export' | 'location';
  pattern?: RegExp;
  maxExports?: number;
  maxLines?: number;
  message: string;
}

export interface StructureViolation {
  type: string;
  line?: number;
  message: string;
  module?: string;
  functionName?: string;
}

export interface FileCheckResult {
  valid: boolean;
  violations: StructureViolation[];
}

export interface AnalysisResult {
  score: number;
  violations: StructureViolation[];
}

export interface ProjectStructureResult {
  valid: boolean;
  missing: string[];
}

export interface AnalysisConfig {
  bannedImports?: string[];
  maxNestingDepth?: number;
  maxFunctionLines?: number;
  disallowAny?: boolean;
  disallowNonNullAssertions?: boolean;
  requireExplicitReturnTypes?: boolean;
}

export class CodeStructureChecker {
  /**
   * Check file naming conventions
   */
  checkFileName(fileName: string, rules: StructureRule[]): boolean {
    for (const rule of rules) {
      if (rule.type === 'naming' && rule.pattern) {
        if (!rule.pattern.test(fileName)) {
          return false;
        }
      }
    }
    return true;
  }

  /**
   * Check file location rules
   */
  checkFileLocation(filePath: string, rules: StructureRule[]): FileCheckResult {
    const violations: StructureViolation[] = [];

    for (const rule of rules) {
      if (rule.type === 'location' && rule.pattern) {
        if (!rule.pattern.test(filePath)) {
          violations.push({
            type: 'location',
            message: rule.message,
          });
        }
      }
    }

    return {
      valid: violations.length === 0,
      violations,
    };
  }

  /**
   * Check for banned imports
   */
  checkImports(code: string, bannedModules: string[]): StructureViolation[] {
    const violations: StructureViolation[] = [];
    const lines = code.split('\n');

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const importMatch = line.match(/import\s+.*?\s+from\s+['"]([^'"]+)['"]/);
      if (importMatch) {
        const module = importMatch[1];
        if (bannedModules.includes(module)) {
          violations.push({
            type: 'banned-import',
            line: i + 1,
            message: `Banned import: ${module}`,
            module,
          });
        }
      }
    }

    return violations;
  }

  /**
   * Check import patterns against rules
   */
  checkImportPatterns(code: string, rules: StructureRule[]): StructureViolation[] {
    const violations: StructureViolation[] = [];
    const lines = code.split('\n');

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const importMatch = line.match(/from\s+['"]([^'"]+)['"]/);
      if (importMatch) {
        const importPath = importMatch[1];
        for (const rule of rules) {
          if (rule.type === 'import' && rule.pattern) {
            if (rule.pattern.test(importPath)) {
              violations.push({
                type: 'import-pattern',
                line: i + 1,
                message: rule.message,
              });
            }
          }
        }
      }
    }

    return violations;
  }

  /**
   * Check export count
   */
  checkExportCount(code: string, rules: StructureRule[]): boolean {
    const exportMatches = code.match(/export\s+(const|let|var|function|class|interface|type)\s+/g);
    const count = exportMatches ? exportMatches.length : 0;

    for (const rule of rules) {
      if (rule.type === 'export' && rule.maxExports !== undefined) {
        if (count > rule.maxExports) {
          return false;
        }
      }
    }

    return true;
  }

  /**
   * Check function length
   */
  checkFunctionLength(code: string, options: { maxLines: number }): StructureViolation[] {
    const violations: StructureViolation[] = [];
    const functionRegex = /(?:export\s+)?(?:async\s+)?function\s+(\w+)\s*\([^)]*\)\s*(?::\s*\w+)?\s*\{/g;
    const lines = code.split('\n');

    let match;
    while ((match = functionRegex.exec(code)) !== null) {
      const functionName = match[1];
      const startIndex = code.substring(0, match.index).split('\n').length;

      // Find function end by counting braces
      let braceCount = 1;
      let endIndex = startIndex;
      let codeIndex = match.index + match[0].length;

      while (braceCount > 0 && codeIndex < code.length) {
        if (code[codeIndex] === '{') braceCount++;
        if (code[codeIndex] === '}') braceCount--;
        if (code[codeIndex] === '\n') endIndex++;
        codeIndex++;
      }

      const lineCount = endIndex - startIndex + 1;
      if (lineCount > options.maxLines) {
        violations.push({
          type: 'function-length',
          line: startIndex,
          message: `Function '${functionName}' exceeds ${options.maxLines} lines (${lineCount})`,
          functionName,
        });
      }
    }

    return violations;
  }

  /**
   * Check nesting depth
   */
  checkNestingDepth(code: string, options: { maxDepth: number }): StructureViolation[] {
    const violations: StructureViolation[] = [];
    const lines = code.split('\n');

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Count leading whitespace to estimate nesting
      const leadingSpaces = line.match(/^(\s*)/);
      const indent = leadingSpaces ? leadingSpaces[1].length : 0;
      const estimatedDepth = Math.floor(indent / 2);

      if (estimatedDepth > options.maxDepth) {
        // Check if this line contains control flow
        if (/\s*(if|for|while|switch|catch)\s*\(/.test(line)) {
          violations.push({
            type: 'nesting-depth',
            line: i + 1,
            message: `Nesting depth exceeds ${options.maxDepth}`,
          });
        }
      }
    }

    return violations;
  }

  /**
   * Calculate cyclomatic complexity
   */
  calculateComplexity(code: string): number {
    // Start with 1 for the function itself
    let complexity = 1;

    // Count branching statements
    const ifStatements = (code.match(/\bif\b/g) || []).length;
    const elseIfStatements = (code.match(/\belse\s+if\b/g) || []).length;
    const forStatements = (code.match(/\bfor\b/g) || []).length;
    const whileStatements = (code.match(/\bwhile\b/g) || []).length;
    const caseStatements = (code.match(/\bcase\b/g) || []).length;
    const catchStatements = (code.match(/\bcatch\b/g) || []).length;
    const ternaryOperators = (code.match(/\?/g) || []).length;
    const andOrOperators = (code.match(/\|\||\u0026\u0026/g) || []).length;

    complexity +=
      ifStatements +
      elseIfStatements +
      forStatements +
      whileStatements +
      caseStatements +
      catchStatements +
      ternaryOperators +
      andOrOperators;

    return complexity;
  }

  /**
   * Check for 'any' types
   */
  checkAnyTypes(code: string): StructureViolation[] {
    const violations: StructureViolation[] = [];
    const lines = code.split('\n');

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/:\s*any\b/.test(line) || /as\s+any/.test(line)) {
        violations.push({
          type: 'any-type',
          line: i + 1,
          message: 'Avoid using "any" type',
        });
      }
    }

    return violations;
  }

  /**
   * Check for explicit return types on exported functions
   */
  checkExplicitReturnTypes(code: string): StructureViolation[] {
    const violations: StructureViolation[] = [];
    // Match function declaration and look ahead for return type
    const functionRegex = /export\s+(?:async\s+)?function\s+(\w+)\s*\([^)]*\)/g;

    let match;
    while ((match = functionRegex.exec(code)) !== null) {
      const functionName = match[1];
      const matchEnd = match.index + match[0].length;
      const functionStart = code.substring(0, match.index);
      const lineNumber = functionStart.split('\n').length;

      // Look ahead for return type annotation (whitespace followed by colon)
      const afterMatch = code.substring(matchEnd, matchEnd + 20);
      const hasReturnType = /^\s*:/.test(afterMatch);

      if (!hasReturnType) {
        violations.push({
          type: 'missing-return-type',
          line: lineNumber,
          message: `Exported function '${functionName}' should have explicit return type`,
          functionName,
        });
      }
    }

    return violations;
  }

  /**
   * Check for non-null assertions
   */
  checkNonNullAssertions(code: string): StructureViolation[] {
    const violations: StructureViolation[] = [];
    const lines = code.split('\n');

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/![;\s),\]]/.test(line) && !/!==/.test(line)) {
        violations.push({
          type: 'non-null-assertion',
          line: i + 1,
          message: 'Avoid using non-null assertions (!)',
        });
      }
    }

    return violations;
  }

  /**
   * Full analysis of code
   */
  analyze(code: string, config: AnalysisConfig): AnalysisResult {
    const violations: StructureViolation[] = [];

    // Check banned imports
    if (config.bannedImports) {
      violations.push(...this.checkImports(code, config.bannedImports));
    }

    // Check nesting depth
    if (config.maxNestingDepth) {
      violations.push(...this.checkNestingDepth(code, { maxDepth: config.maxNestingDepth }));
    }

    // Check function length
    if (config.maxFunctionLines) {
      violations.push(...this.checkFunctionLength(code, { maxLines: config.maxFunctionLines }));
    }

    // Check any types
    if (config.disallowAny) {
      violations.push(...this.checkAnyTypes(code));
    }

    // Check non-null assertions
    if (config.disallowNonNullAssertions) {
      violations.push(...this.checkNonNullAssertions(code));
    }

    // Check explicit return types
    if (config.requireExplicitReturnTypes) {
      violations.push(...this.checkExplicitReturnTypes(code));
    }

    // Calculate score (100 - 10 per violation, min 0)
    const score = Math.max(0, 100 - violations.length * 10);

    return {
      score,
      violations,
    };
  }

  /**
   * Validate project structure
   */
  validateProjectStructure(
    requiredStructure: Record<string, boolean>,
    existingFiles: string[]
  ): ProjectStructureResult {
    const missing: string[] = [];

    for (const [dir, required] of Object.entries(requiredStructure)) {
      if (required) {
        const hasFileInDir = existingFiles.some((file) =>
          file.startsWith(dir + '/') || file === dir
        );
        if (!hasFileInDir) {
          missing.push(dir);
        }
      }
    }

    return {
      valid: missing.length === 0,
      missing,
    };
  }
}
