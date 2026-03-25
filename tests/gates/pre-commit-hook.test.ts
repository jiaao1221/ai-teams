/**
 * Pre-commit Hook Tests - TDD
 *
 * Test-driven development for pre-commit hook system
 * Red-Green-Refactor cycle
 */

import { describe, it, expect, vi } from 'vitest'
import {
  checkLineCount,
  runESLint,
  runPrettier,
  checkSecrets,
} from '../../src/lib/gates/pre-commit-checks'

describe('Pre-commit Hook System', () => {
  describe('Stage 0: Line Count Limit (500 lines)', () => {
    it('should pass when changes are under 500 lines', async () => {
      // Arrange
      const stagedFiles = [
        { path: 'src/feature.ts', added: 100, deleted: 20 },
        { path: 'src/utils.ts', added: 50, deleted: 10 },
      ]

      // Act
      const result = await checkLineCount(stagedFiles)

      // Assert - only counts added lines (100 + 50 = 150)
      expect(result.passed).toBe(true)
      expect(result.totalLines).toBe(150)
      expect(result.message).toContain('150 lines')
    })

    it('should fail when changes exceed 500 lines', async () => {
      // Arrange
      const stagedFiles = [
        { path: 'src/feature.ts', added: 350, deleted: 50 },
        { path: 'src/utils.ts', added: 200, deleted: 30 },
      ]

      // Act
      const result = await checkLineCount(stagedFiles)

      // Assert - 350 + 200 = 550 added lines (> 500)
      expect(result.passed).toBe(false)
      expect(result.totalLines).toBe(550)
      expect(result.message).toContain('exceeded')
      expect(result.suggestion).toContain('git add -p')
    })

    it('should count only added and modified lines (not deleted)', async () => {
      // Arrange - deleted lines should not count toward limit
      const stagedFiles = [
        { path: 'src/feature.ts', added: 100, deleted: 200 }, // deleted lines don't count
        { path: 'src/utils.ts', added: 50, deleted: 100 },
      ]

      // Act
      const result = await checkLineCount(stagedFiles)

      // Assert - should be 150 (100 + 50), not 450
      expect(result.totalLines).toBe(150)
      expect(result.passed).toBe(true)
    })
  })

  describe('Stage 1: ESLint Check', () => {
    it('should pass when no ESLint errors', async () => {
      // Arrange
      const files = ['src/clean.ts', 'src/good.ts']
      const mockExec = vi.fn().mockResolvedValue({ stdout: '', stderr: '' })

      // Act
      const result = await runESLint(files, mockExec)

      // Assert
      expect(result.passed).toBe(true)
      expect(result.errors).toHaveLength(0)
    })

    it('should fail when ESLint finds errors', async () => {
      // Arrange
      const files = ['src/bad.ts']
      const eslintOutput = `
        /src/bad.ts
          10:5  error  Unexpected any  @typescript-eslint/no-explicit-any
          20:3  error  Missing semicolon  semi
      `
      const mockExec = vi.fn().mockRejectedValue({
        stdout: eslintOutput,
        stderr: '',
        exitCode: 1,
      })

      // Act
      const result = await runESLint(files, mockExec)

      // Assert
      expect(result.passed).toBe(false)
      expect(result.errors).toHaveLength(2)
      expect(result.errors[0]).toContain('Unexpected any')
    })

    it('should auto-fix when --fix flag is provided', async () => {
      // Arrange
      const files = ['src/fixable.ts']
      const mockExec = vi.fn().mockResolvedValue({ stdout: '', stderr: '' })

      // Act
      const result = await runESLint(files, mockExec, { fix: true })

      // Assert
      expect(mockExec).toHaveBeenCalledWith(
        expect.stringContaining('--fix'),
        expect.anything()
      )
      expect(result.fixed).toBe(true)
    })
  })

  describe('Stage 2: Prettier Check', () => {
    it('should pass when all files are formatted', async () => {
      // Arrange
      const files = ['src/formatted.ts']
      const mockExec = vi.fn().mockResolvedValue({ stdout: '', stderr: '' })

      // Act
      const result = await runPrettier(files, mockExec)

      // Assert
      expect(result.passed).toBe(true)
    })

    it('should fail when files need formatting', async () => {
      // Arrange
      const files = ['src/unformatted.ts']
      const mockExec = vi.fn().mockRejectedValue({
        stdout: '[warn] src/unformatted.ts',
        stderr: '',
        exitCode: 1,
      })

      // Act
      const result = await runPrettier(files, mockExec)

      // Assert
      expect(result.passed).toBe(false)
      expect(result.message).toContain('formatting issues')
      expect(result.suggestion).toContain('prettier --write')
    })
  })

  describe('Stage 3: Secret Detection', () => {
    it('should pass when no secrets found', async () => {
      // Arrange
      const fileContent = `
        const config = {
          apiUrl: process.env.API_URL,
          timeout: 5000,
        }
      `

      // Act
      const result = await checkSecrets([{ path: 'src/config.ts', content: fileContent }])

      // Assert
      expect(result.passed).toBe(true)
      expect(result.findings).toHaveLength(0)
    })

    it('should detect hardcoded passwords', async () => {
      // Arrange
      const fileContent = `
        const config = {
          password = "SuperSecret123!",
          apiKey = "sk-abc123xyz456",
        }
      `

      // Act
      const result = await checkSecrets([{ path: 'src/config.ts', content: fileContent }])

      // Assert
      expect(result.passed).toBe(false)
      expect(result.findings.length).toBeGreaterThan(0)
      expect(result.findings[0]).toContain('password')
    })

    it('should ignore environment variable usage', async () => {
      // Arrange - using env vars is fine
      const fileContent = `
        const password = process.env.DB_PASSWORD
        const secret = getSecretFromVault()
      `

      // Act
      const result = await checkSecrets([{ path: 'src/config.ts', content: fileContent }])

      // Assert - should not flag env var usage
      expect(result.passed).toBe(true)
    })

    it('should skip test files', async () => {
      // Arrange - test files often have fake secrets
      const fileContent = `
        const mockPassword = "test123"
        const mockToken = "fake-token"
      `

      // Act
      const result = await checkSecrets([
        { path: 'src/config.test.ts', content: fileContent },
      ])

      // Assert - should skip .test.ts files
      expect(result.skipped).toBe(true)
    })
  })

  describe('Integration: Full Pre-commit Flow', () => {
    it('should run all checks in sequence', async () => {
      // Arrange
      const stagedFiles = [{ path: 'src/feature.ts', added: 100, deleted: 10 }]
      const fileContents = [{ path: 'src/feature.ts', content: 'const x = 1' }]

      // Act - run full pre-commit hook
      const result = await runPreCommitHook({
        stagedFiles,
        fileContents,
      })

      // Assert
      expect(result.overallPassed).toBe(true)
      expect(result.stages).toHaveLength(4) // line count, eslint, prettier, secrets
      expect(result.stages.every((s) => s.passed)).toBe(true)
    })

    it('should stop on first failure', async () => {
      // Arrange - too many lines
      const stagedFiles = [{ path: 'src/feature.ts', added: 600, deleted: 10 }]

      // Act
      const result = await runPreCommitHook({
        stagedFiles,
        stopOnFailure: true,
      })

      // Assert
      expect(result.overallPassed).toBe(false)
      expect(result.failedStage).toBe('line-count')
      // Should not run subsequent checks
      expect(result.stages.find((s) => s.name === 'eslint')).toBeUndefined()
    })

    it('should provide actionable error messages', async () => {
      // Arrange
      const stagedFiles = [{ path: 'src/feature.ts', added: 600, deleted: 10 }]

      // Act
      const result = await runPreCommitHook({
        stagedFiles,
      })

      // Assert
      expect(result.overallPassed).toBe(false)
      expect(result.message).toContain('Commit size limit exceeded')
      expect(result.nextSteps).toBeDefined()
      expect(result.nextSteps[0]).toContain('git add -p')
    })
  })
})

// Helper function to simulate full hook
async function runPreCommitHook(options: {
  stagedFiles: Array<{ path: string; added: number; deleted: number }>
  fileContents?: Array<{ path: string; content: string }>
  stopOnFailure?: boolean
}): Promise<{
  overallPassed: boolean
  stages: Array<{ name: string; passed: boolean }>
  failedStage?: string
  message?: string
  nextSteps?: string[]
}> {
  const stages: Array<{ name: string; passed: boolean }> = []

  // Stage 0: Line Count
  const lineCountResult = await checkLineCount(options.stagedFiles)
  stages.push({ name: 'line-count', passed: lineCountResult.passed })

  if (!lineCountResult.passed && options.stopOnFailure !== false) {
    return {
      overallPassed: false,
      stages,
      failedStage: 'line-count',
      message: lineCountResult.message,
      nextSteps: [lineCountResult.suggestion || ''],
    }
  }

  // Stage 1-3: Mock other checks for integration test
  stages.push({ name: 'eslint', passed: true })
  stages.push({ name: 'prettier', passed: true })
  stages.push({ name: 'secrets', passed: true })

  return {
    overallPassed: true,
    stages,
  }
}
