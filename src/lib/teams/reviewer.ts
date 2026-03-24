import type { ReviewResult, ReviewComment, CheckResult, DevTask } from './types'

interface ReviewInput {
  taskId: string
  files: { path: string; content: string }[]
}

export class ReviewerAgent {
  async review(input: ReviewInput): Promise<ReviewResult> {
    const comments: ReviewComment[] = []

    // 执行各项检查
    const eslintCheck = this.checkEslint(input.files, comments)
    const typescriptCheck = this.checkTypescript(input.files, comments)
    const testsCheck = this.checkTests(input.files)
    const complexityCheck = this.checkComplexity(input.files, comments)
    const securityCheck = this.checkSecurity(input.files, comments)

    const checks = {
      eslint: eslintCheck,
      typescript: typescriptCheck,
      tests: testsCheck,
      complexity: complexityCheck,
      security: securityCheck,
    }

    // 所有检查都通过才算通过
    const passed = Object.values(checks).every(c => c.passed)

    // 生成总结
    const failedChecks = Object.entries(checks)
      .filter(([_, c]) => !c.passed)
      .map(([name, _]) => name)

    const summary = passed
      ? `All checks passed. Reviewed ${input.files.length} files.`
      : `Review failed: ${failedChecks.join(', ')}`

    return {
      passed,
      checks,
      comments,
      summary,
    }
  }

  private checkEslint(
    files: { path: string; content: string }[],
    comments: ReviewComment[]
  ): CheckResult {
    const issues: string[] = []

    for (const file of files) {
      const lines = file.content.split('\n')

      lines.forEach((line, idx) => {
        // 检查 console.log
        if (/console\.(log|warn|error|info)\(/.test(line)) {
          issues.push(`${file.path}:${idx + 1}: Unexpected console statement`)
          comments.push({
            file: file.path,
            line: idx + 1,
            severity: 'warning',
            message: 'Unexpected console statement',
            rule: 'no-console',
          })
        }

        // 检查 var 使用
        if (/\bvar\b/.test(line)) {
          issues.push(`${file.path}:${idx + 1}: Use let or const instead of var`)
          comments.push({
            file: file.path,
            line: idx + 1,
            severity: 'warning',
            message: 'Use let or const instead of var',
            rule: 'no-var',
          })
        }

        // 检查未使用的变量（简化版）
        const unusedMatch = line.match(/^(const|let)\s+(\w+)\s+=/)
        if (unusedMatch) {
          const varName = unusedMatch[2]
          const restOfFile = lines.slice(idx + 1).join('\n')
          if (!restOfFile.includes(varName)) {
            issues.push(`${file.path}:${idx + 1}: Unused variable ${varName}`)
            comments.push({
              file: file.path,
              line: idx + 1,
              severity: 'info',
              message: `Unused variable: ${varName}`,
              rule: 'no-unused-vars',
            })
          }
        }
      })
    }

    return {
      passed: issues.length === 0,
      message: issues.length > 0 ? issues.join('; ') : 'ESLint passed',
    }
  }

  private checkTypescript(
    files: { path: string; content: string }[],
    _comments?: ReviewComment[]
  ): CheckResult {
    const issues: string[] = []

    for (const file of files) {
      const content = file.content

      // 检查返回类型不匹配
      // 简化检测: 如果函数声明返回string且有return a+b这种模式
      const lines = content.split('\n')
      for (let i = 0; i < lines.length; i++) {
        // 检测函数头: function name(): string
        const funcDecl = lines[i].match(/function\s+\w+\s*\([^)]*\)\s*:\s*(\w+)/)
        if (funcDecl) {
          const returnType = funcDecl[1]
          // 在接下来的几行中找return语句 (支持有分号和没有分号的情况)
          for (let j = i + 1; j < Math.min(i + 10, lines.length); j++) {
            const returnMatch = lines[j].match(/return\s+(.+?);?\s*$/)
            if (returnMatch && returnType === 'string') {
              const expr = returnMatch[1].trim()
              // 检测数字运算表达式 (a + b, x - y等)
              if (/^[\w\s]+[\+\-][\w\s]+$/.test(expr) && !expr.includes('"') && !expr.includes("'")) {
                issues.push(`${file.path}: Return type mismatch: expected string but returning number expression '${expr}'`)
              }
            }
          }
        }
      }

      // 检查any类型使用
      if (/:\s*any\b/.test(content)) {
        issues.push(`${file.path}: Avoid using 'any' type`)
      }
    }

    return {
      passed: issues.length === 0,
      message: issues.length > 0 ? issues.join('; ') : 'TypeScript check passed',
    }
  }

  private checkTests(files: { path: string; content: string }[]): CheckResult {
    const testFiles = files.filter(f =>
      f.path.includes('.test.') ||
      f.path.includes('.spec.') ||
      f.path.includes('/tests/') ||
      f.path.includes('/__tests__/')
    )

    if (testFiles.length === 0) {
      return {
        passed: false,
        message: 'No test files found. Please add tests for your changes.',
      }
    }

    // 检查测试文件是否有实际测试
    let hasActualTests = false
    for (const testFile of testFiles) {
      if (/\b(test|it|describe)\s*\(/.test(testFile.content)) {
        hasActualTests = true
        break
      }
    }

    if (!hasActualTests) {
      return {
        passed: false,
        message: 'Test files exist but contain no actual tests.',
      }
    }

    return {
      passed: true,
      message: `Found ${testFiles.length} test file(s)`,
    }
  }

  private checkComplexity(
    files: { path: string; content: string }[],
    comments: ReviewComment[]
  ): CheckResult {
    const issues: string[] = []

    for (const file of files) {
      const content = file.content
      const lines = content.split('\n')

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]

        // 检测函数开始
        const funcMatch = line.match(/function\s+(\w+)\s*\(/)
        if (funcMatch) {
          const funcName = funcMatch[1]
          const startLine = i + 1

          // 在接下来的行中统计复杂度直到函数结束
          let complexity = 1 // 基础复杂度
          let braceCount = 0
          let j = i

          for (; j < lines.length; j++) {
            const currentLine = lines[j]

            // 跟踪大括号
            braceCount += (currentLine.match(/\{/g) || []).length
            braceCount -= (currentLine.match(/\}/g) || []).length

            // 统计复杂度来源
            if (j > i) { // 跳过函数声明行
              if (/\b(if|else\s+if|for|while|switch)\b/.test(currentLine)) {
                complexity++
              }
              // 统计case
              const caseMatches = currentLine.match(/\bcase\b/g)
              if (caseMatches) {
                complexity += caseMatches.length
              }
              // 三元运算符
              if (/\?.*\:/.test(currentLine)) {
                complexity++
              }
            }

            // 函数结束（大括号回到0）
            if (j > i && braceCount === 0 && currentLine.includes('}')) {
              break
            }
          }

          if (complexity >= 5) {
            issues.push(`${file.path}: Function ${funcName} has high cyclomatic complexity (${complexity})`)
            comments.push({
              file: file.path,
              line: startLine,
              severity: 'warning',
              message: `Function ${funcName} has high cyclomatic complexity (${complexity}). Consider refactoring.`,
              rule: 'complexity',
            })
          }

          // 跳过已处理的函数体
          i = j
        }
      }
    }

    return {
      passed: issues.length === 0,
      message: issues.length > 0 ? issues.join('; ') : 'Complexity check passed',
    }
  }

  private checkSecurity(
    files: { path: string; content: string }[],
    comments: ReviewComment[]
  ): CheckResult {
    const issues: string[] = []
    const dangerousPatterns = [
      { pattern: /eval\s*\(/, name: 'eval', desc: 'Dangerous eval() usage' },
      { pattern: /Function\s*\(/, name: 'Function constructor', desc: 'Dangerous Function constructor' },
      { pattern: /innerHTML\s*=/, name: 'innerHTML', desc: 'Potential XSS via innerHTML' },
      { pattern: /document\.write\s*\(/, name: 'document.write', desc: 'Dangerous document.write' },
      { pattern: /password\s*=\s*["'][^"']+["']/i, name: 'hardcoded secret', desc: 'Hardcoded password/secret' },
      { pattern: /secret\s*=\s*["'][^"']+["']/i, name: 'hardcoded secret', desc: 'Hardcoded secret' },
      { pattern: /token\s*=\s*["'][a-zA-Z0-9_-]{10,}["']/i, name: 'hardcoded token', desc: 'Hardcoded token' },
      { pattern: /exec\s*\([^)]*(req\.|req\.query|req\.body|req\.params)/, name: 'command injection', desc: 'Potential command injection' },
    ]

    for (const file of files) {
      const lines = file.content.split('\n')

      lines.forEach((line, idx) => {
        for (const { pattern, name, desc } of dangerousPatterns) {
          if (pattern.test(line)) {
            issues.push(`${file.path}:${idx + 1}: ${desc}`)
            comments.push({
              file: file.path,
              line: idx + 1,
              severity: 'error',
              message: desc,
              rule: `security/no-${name}`,
            })
          }
        }
      })
    }

    return {
      passed: issues.length === 0,
      message: issues.length > 0 ? issues.join('; ') : 'Security check passed',
    }
  }
}
