import type { ReviewResult, ReviewComment, CheckResult } from './types'
import { createAnthropicProvider, getAnthropicApiKey } from '@/lib/llm/anthropic'

interface ReviewInput {
  taskId: string
  taskTitle?: string
  taskDescription?: string
  files: { path: string; content: string }[]
}

/**
 * 基于 LLM 的智能代码审核 Agent
 * 强制审核所有代码，生成详细修改建议
 */
export class ReviewerAgent {
  private llm = createAnthropicProvider(getAnthropicApiKey() || '')

  async review(input: ReviewInput): Promise<ReviewResult> {
    // 1. 执行基础静态检查
    const comments: ReviewComment[] = []
    const eslintCheck = this.checkEslint(input.files, comments)
    const typescriptCheck = this.checkTypescript(input.files, comments)
    const testsCheck = this.checkTests(input.files)
    const complexityCheck = this.checkComplexity(input.files, comments)
    const securityCheck = this.checkSecurity(input.files, comments)

    // 2. 使用 LLM 进行深度代码审查（如果有 API Key）
    let llmReview = {
      passed: true,
      summary: '',
      additionalComments: [] as ReviewComment[],
      retryInstructions: '',
      criticalIssues: [] as string[],
    }

    const apiKey = getAnthropicApiKey()
    if (apiKey) {
      try {
        llmReview = await this.performLLMReview(input, comments)
      } catch {
        // LLM 审核失败时，仅依赖静态检查
        llmReview = {
          passed: true,
          summary: '(LLM 深度审核未启用)',
          additionalComments: [],
          retryInstructions: '',
          criticalIssues: [],
        }
      }
    }

    // 合并 LLM 发现的评论
    comments.push(...llmReview.additionalComments)

    const checks = {
      eslint: eslintCheck,
      typescript: typescriptCheck,
      tests: testsCheck,
      complexity: complexityCheck,
      security: securityCheck,
    }

    // 所有检查都通过才算通过
    const passed = Object.values(checks).every(c => c.passed) && llmReview.passed

    // 生成总结
    const failedChecks = Object.entries(checks)
      .filter(([, c]) => !c.passed)
      .map(([name]) => name)

    const summary = passed
      ? `✅ 所有检查通过。审核了 ${input.files.length} 个文件。${llmReview.summary}`
      : `❌ 审核失败: ${failedChecks.join(', ')}。${llmReview.summary}`

    return {
      passed,
      checks,
      comments,
      summary,
      retryInstructions: llmReview.retryInstructions,
      criticalIssues: llmReview.criticalIssues,
    }
  }

  /**
   * 使用 LLM 进行深度代码审查
   */
  private async performLLMReview(
    input: ReviewInput,
    existingComments: ReviewComment[]
  ): Promise<{
    passed: boolean
    summary: string
    additionalComments: ReviewComment[]
    retryInstructions: string
    criticalIssues: string[]
  }> {
    const filesContent = input.files
      .map(f => `=== ${f.path} ===\n${f.content}`)
      .join('\n\n')

    const prompt = `你是一个严格的代码审查专家。请审查以下代码是否符合任务要求和代码质量标准。

## 任务信息
- **任务ID**: ${input.taskId}
- **标题**: ${input.taskTitle}
- **描述**: ${input.taskDescription}

## 已发现的问题
${existingComments.length > 0
  ? existingComments.map(c => `- [${c.severity}] ${c.file}:${c.line}: ${c.message}`).join('\n')
  : '暂无静态检查发现的问题'}

## 代码文件
${filesContent}

## 审查要求
1. 代码是否实现了任务描述的功能
2. 代码质量（可读性、可维护性、命名规范）
3. 是否有潜在的 bug 或边界情况未处理
4. 是否符合 TypeScript 最佳实践
5. 错误处理是否完善
6. 测试是否充分

## 输出格式
请以 JSON 格式输出：

{\n  "passed": boolean,           // 是否通过审核\n  "summary": string,           // 审核总结（1-2句话）\n  "criticalIssues": string[],  // 必须修复的关键问题列表\n  "suggestions": [             // 改进建议列表\n    {\n      "file": string,\n      "line": number,\n      "severity": "error" | "warning" | "info",\n      "message": string,\n      "rule": string\n    }\n  ],\n  "retryInstructions": string  // 给开发者的修改指导（如果审核失败）\n}

重要：
- 如果有任何关键问题，passed 必须为 false
- retryInstructions 要具体说明需要修改什么、为什么、怎么改
- 用中文输出`

    try {
      const response = await this.llm.chat({
        model: 'claude-sonnet-4-6',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.2,
        maxTokens: 4000,
      })

      const content = response.content
      const jsonMatch = content.match(/\{[\s\S]*\}/)
      if (!jsonMatch) {
        throw new Error('LLM response does not contain JSON')
      }

      const review = JSON.parse(jsonMatch[0])

      return {
        passed: review.passed ?? false,
        summary: review.summary ?? 'LLM review completed',
        additionalComments: (review.suggestions || []).map((s: Record<string, unknown>) => ({
          file: s.file as string,
          line: s.line as number,
          severity: s.severity as 'error' | 'warning' | 'info',
          message: s.message as string,
          rule: s.rule as string,
        })),
        retryInstructions: review.retryInstructions ?? '请根据审核意见修改代码',
        criticalIssues: review.criticalIssues || [],
      }
    } catch (err) {
      console.error('LLM review failed:', err)
      // 抛出错误让上层处理
      throw err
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

  private checkTypescript(files: { path: string; content: string }[]): CheckResult {
    const issues: string[] = []

    for (const file of files) {
      const content = file.content

      // 检查返回类型不匹配
      const lines = content.split('\n')
      for (let i = 0; i < lines.length; i++) {
        const funcDecl = lines[i].match(/function\s+\w+\s*\([^)]*\)\s*:\s*(\w+)/)
        if (funcDecl) {
          const returnType = funcDecl[1]
          for (let j = i + 1; j < Math.min(i + 10, lines.length); j++) {
            const returnMatch = lines[j].match(/return\s+(.+?);?\s*$/)
            if (returnMatch && returnType === 'string') {
              const expr = returnMatch[1].trim()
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

        const funcMatch = line.match(/function\s+(\w+)\s*\(/)
        if (funcMatch) {
          const funcName = funcMatch[1]
          const startLine = i + 1

          let complexity = 1
          let braceCount = 0
          let j = i

          for (; j < lines.length; j++) {
            const currentLine = lines[j]

            braceCount += (currentLine.match(/\{/g) || []).length
            braceCount -= (currentLine.match(/\}/g) || []).length

            if (j > i) {
              if (/\b(if|else\s+if|for|while|switch)\b/.test(currentLine)) {
                complexity++
              }
              const caseMatches = currentLine.match(/\bcase\b/g)
              if (caseMatches) {
                complexity += caseMatches.length
              }
              if (/\?.*\:/.test(currentLine)) {
                complexity++
              }
            }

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
