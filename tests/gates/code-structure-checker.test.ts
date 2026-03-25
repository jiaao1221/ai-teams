import { describe, it, expect, beforeEach } from 'vitest';
import {
  CodeStructureChecker,
  StructureRule,
  StructureViolation,
} from '@/lib/gates/code-structure-checker';

describe('CodeStructureChecker', () => {
  let checker: CodeStructureChecker;

  beforeEach(() => {
    checker = new CodeStructureChecker();
  });

  describe('file naming conventions', () => {
    it('should validate kebab-case for utility files', () => {
      const rules: StructureRule[] = [
        { type: 'naming', pattern: /^[a-z0-9-]+\.ts$/, message: 'Use kebab-case' },
      ];

      expect(checker.checkFileName('my-util.ts', rules)).toBe(true);
      expect(checker.checkFileName('MyUtil.ts', rules)).toBe(false);
      expect(checker.checkFileName('my_util.ts', rules)).toBe(false);
    });

    it('should validate PascalCase for component files', () => {
      const rules: StructureRule[] = [
        { type: 'naming', pattern: /^[A-Z][a-zA-Z0-9]+\.tsx$/, message: 'Use PascalCase' },
      ];

      expect(checker.checkFileName('Button.tsx', rules)).toBe(true);
      expect(checker.checkFileName('button.tsx', rules)).toBe(false);
    });

    it('should validate directory structure', () => {
      const files = [
        'src/components/Button.tsx',
        'src/lib/utils.ts',
        'src/app/page.tsx',
      ];

      const rules: StructureRule[] = [
        { type: 'location', pattern: /^src\//, message: 'Files must be in src/' },
      ];

      const results = files.map((f) => checker.checkFileLocation(f, rules));
      expect(results.every((r) => r.valid)).toBe(true);
    });
  });

  describe('import/export validation', () => {
    it('should detect banned imports', () => {
      const code = `import fs from 'fs';\nimport path from 'path';`;
      const banned = ['fs', 'child_process'];

      const violations = checker.checkImports(code, banned);

      expect(violations).toHaveLength(1);
      expect(violations[0].module).toBe('fs');
    });

    it('should enforce path aliases over relative imports', () => {
      const code = `import { helper } from '../../../lib/helper';`;
      const rules: StructureRule[] = [
        {
          type: 'import',
          pattern: /^\.\.\/\.\.\//,
          message: 'Use @/ alias instead of deep relative imports',
        },
      ];

      const violations = checker.checkImportPatterns(code, rules);

      expect(violations).toHaveLength(1);
      expect(violations[0].message).toContain('@/ alias');
    });

    it('should validate export patterns', () => {
      const code = `export const foo = 1;\nexport const bar = 2;`;
      const rules: StructureRule[] = [
        { type: 'export', maxExports: 3, message: 'Max 3 exports per file' },
      ];

      expect(checker.checkExportCount(code, rules)).toBe(true);

      const tooMany = `export const a=1; export const b=2; export const c=3; export const d=4;`;
      expect(checker.checkExportCount(tooMany, rules)).toBe(false);
    });
  });

  describe('code complexity checks', () => {
    it('should detect functions exceeding max lines', () => {
      const code = `
        function longFunction() {
          const a = 1;
          const b = 2;
          const c = 3;
          const d = 4;
          const e = 5;
          return a + b + c + d + e;
        }
      `;

      const violations = checker.checkFunctionLength(code, { maxLines: 5 });

      expect(violations.length).toBeGreaterThan(0);
      expect(violations[0].message).toContain('lines');
    });

    it('should detect deep nesting', () => {
      const code = `
        function nested() {
          if (true) {
            if (true) {
              if (true) {
                if (true) {
                  return 'too deep';
                }
              }
            }
          }
        }
      `;

      const violations = checker.checkNestingDepth(code, { maxDepth: 3 });

      expect(violations.length).toBeGreaterThan(0);
    });

    it('should calculate cyclomatic complexity', () => {
      const code = `
        function complex(a, b, c) {
          if (a) {
            if (b) return 1;
            else if (c) return 2;
          }
          for (let i = 0; i < 10; i++) {
            if (i > 5) break;
          }
          return 0;
        }
      `;

      const complexity = checker.calculateComplexity(code);

      expect(complexity).toBeGreaterThan(5);
    });
  });

  describe('type safety checks', () => {
    it('should detect any types', () => {
      const code = `const data: any = fetchData();`;

      const violations = checker.checkAnyTypes(code);

      expect(violations).toHaveLength(1);
      expect(violations[0].message).toContain('any');
    });

    it('should enforce explicit return types on exported functions', () => {
      const code = `
        export function helper() { return 42; }
        export function typed(): number { return 42; }
      `;

      const violations = checker.checkExplicitReturnTypes(code);

      expect(violations).toHaveLength(1);
      expect(violations[0].functionName).toBe('helper');
    });

    it('should detect non-null assertions', () => {
      const code = `const value = maybeNull!;`;

      const violations = checker.checkNonNullAssertions(code);

      expect(violations).toHaveLength(1);
    });
  });

  describe('full file analysis', () => {
    it('should analyze complete file and return all violations', () => {
      const code = `
import fs from 'fs';

export function processFile(): any {
  const data = fs.readFileSync('file.txt')!;
  if (data) {
    if (data.length > 0) {
      if (data[0]) {
        return data;
      }
    }
  }
  return null;
}
      `;

      const config = {
        bannedImports: ['fs'],
        maxNestingDepth: 2,
        disallowAny: true,
        disallowNonNullAssertions: true,
      };

      const result = checker.analyze(code, config);

      expect(result.violations.length).toBeGreaterThan(0);
      expect(result.score).toBeLessThan(100);
    });

    it('should pass clean code', () => {
      const code = `
import { helper } from '@/lib/helper';

export function processFile(): string {
  const data = helper();
  return data || 'default';
}
      `;

      const config = {
        bannedImports: ['fs'],
        maxNestingDepth: 3,
        disallowAny: true,
        disallowNonNullAssertions: true,
      };

      const result = checker.analyze(code, config);

      expect(result.violations).toHaveLength(0);
      expect(result.score).toBe(100);
    });
  });

  describe('project structure validation', () => {
    it('should validate required directory structure', () => {
      const structure = {
        'src/lib': true,
        'src/components': true,
        'tests': true,
      };

      const existingFiles = [
        'src/lib/helper.ts',
        'src/components/Button.tsx',
        'tests/helper.test.ts',
      ];

      const result = checker.validateProjectStructure(structure, existingFiles);

      expect(result.valid).toBe(true);
    });

    it('should detect missing required directories', () => {
      const structure = {
        'src/lib': true,
        'src/app': true,
      };

      const existingFiles = ['src/lib/helper.ts'];

      const result = checker.validateProjectStructure(structure, existingFiles);

      expect(result.valid).toBe(false);
      expect(result.missing).toContain('src/app');
    });
  });
});
