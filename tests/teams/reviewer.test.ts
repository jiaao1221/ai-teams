import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ReviewerAgent } from '../../src/lib/teams/reviewer'
import type { ReviewResult, DevTask } from '../../src/lib/teams/types'

describe('ReviewerAgent', () => {
  let reviewer: ReviewerAgent

  beforeEach(() => {
    reviewer = new ReviewerAgent()
  })

  describe('代码审查', () => {
    it('应该执行ESLint检查', async () => {
      const code = `
        const x = 1
        var y = 2
        console.log(x, y)
      `

      const result = await reviewer.review({
        taskId: 'task-1',
        files: [{ path: 'test.ts', content: code }],
      })

      expect(result.checks.eslint.passed).toBe(false)
      expect(result.checks.eslint.message).toContain('console')
    })

    it('应该执行TypeScript类型检查', async () => {
      const code = `
        function add(a: number, b: number): string {
          return a + b
        }
      `

      const result = await reviewer.review({
        taskId: 'task-1',
        files: [{ path: 'test.ts', content: code }],
      })

      expect(result.checks.typescript.passed).toBe(false)
    })

    it('应该检查测试文件存在', async () => {
      const result = await reviewer.review({
        taskId: 'task-1',
        files: [
          { path: 'src/feature.ts', content: 'export const x = 1' },
        ],
      })

      expect(result.checks.tests.passed).toBe(false)
      expect(result.checks.tests.message).toContain('No test files')
    })

    it('存在测试文件时应该通过检查', async () => {
      const result = await reviewer.review({
        taskId: 'task-1',
        files: [
          { path: 'src/feature.ts', content: 'export const x = 1' },
          { path: 'tests/feature.test.ts', content: 'test("x", () => {})' },
        ],
      })

      expect(result.checks.tests.passed).toBe(true)
    })

    it('应该检查代码复杂度', async () => {
      const complexCode = `
        function complex(x: number): number {
          if (x > 0) {
            if (x > 10) {
              if (x > 100) {
                return 1
              } else if (x > 50) {
                return 2
              } else {
                return 3
              }
            }
          }
          return 0
        }
      `

      const result = await reviewer.review({
        taskId: 'task-1',
        files: [{ path: 'complex.ts', content: complexCode }],
      })

      expect(result.checks.complexity.passed).toBe(false)
      expect(result.checks.complexity.message).toContain('cyclomatic complexity')
    })

    it('应该检查安全风险', async () => {
      const insecureCode = `
        const password = "hardcoded-secret"
        eval(userInput)
      `

      const result = await reviewer.review({
        taskId: 'task-1',
        files: [{ path: 'insecure.ts', content: insecureCode }],
      })

      expect(result.checks.security.passed).toBe(false)
      expect(result.comments.some(c => c.severity === 'error')).toBe(true)
    })
  })

  describe('审查报告', () => {
    it('所有检查通过时整体通过', async () => {
      const result = await reviewer.review({
        taskId: 'task-1',
        files: [
          { path: 'src/good.ts', content: 'export const x = 1' },
          { path: 'tests/good.test.ts', content: 'test("x", () => { expect(1).toBe(1) })' },
        ],
      })

      expect(result.passed).toBe(true)
      expect(result.summary).toContain('passed')
    })

    it('任一检查失败时整体失败', async () => {
      const result = await reviewer.review({
        taskId: 'task-1',
        files: [
          { path: 'src/bad.ts', content: 'eval("evil")' },
        ],
      })

      expect(result.passed).toBe(false)
      expect(result.summary).toContain('failed')
    })

    it('应该生成详细的评论列表', async () => {
      const code = `
        const pwd = "secret123"
        var unused = 1
      `

      const result = await reviewer.review({
        taskId: 'task-1',
        files: [{ path: 'code.ts', content: code }],
      })

      expect(result.comments.length).toBeGreaterThan(0)
      expect(result.comments[0]).toHaveProperty('file')
      expect(result.comments[0]).toHaveProperty('line')
      expect(result.comments[0]).toHaveProperty('severity')
      expect(result.comments[0]).toHaveProperty('message')
    })
  })

  describe('批量审查', () => {
    it('应该支持审查多个文件', async () => {
      const result = await reviewer.review({
        taskId: 'task-1',
        files: [
          { path: 'src/a.ts', content: 'export const a = 1' },
          { path: 'src/b.ts', content: 'export const b = 2' },
          { path: 'tests/a.test.ts', content: 'test("a", () => {})' },
        ],
      })

      expect(result.checks.tests.passed).toBe(true)
    })

    it('应该按文件生成评论', async () => {
      const result = await reviewer.review({
        taskId: 'task-1',
        files: [
          { path: 'src/a.ts', content: 'const x = "hardcoded"' },
          { path: 'src/b.ts', content: 'const y = "secret"' },
        ],
      })

      const aComments = result.comments.filter(c => c.file === 'src/a.ts')
      const bComments = result.comments.filter(c => c.file === 'src/b.ts')

      expect(aComments.length + bComments.length).toBeGreaterThan(0)
    })
  })
})
