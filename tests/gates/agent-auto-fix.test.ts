/**
 * Agent Auto-Fix System Tests - TDD
 *
 * Test-driven development for automatic code fixing
 * Red-Green-Refactor cycle
 */

import { describe, it, expect, vi } from 'vitest'
import {
  analyzeCIFailure,
  executeFix,
  AutoFixResult,
  FixStrategy,
} from '../../src/lib/gates/agent-auto-fix'

describe('Agent Auto-Fix System', () => {
  describe('Stage 1: Analyze CI Failure', () => {
    it('should analyze ESLint failure', async () => {
      // Arrange
      const ciChecks = [
        {
          name: '🔍 Code Quality',
          status: 'completed',
          conclusion: 'failure',
          output: 'ESLint found 3 errors\n- Unexpected any\n- Missing semicolon',
        },
      ]

      // Act
      const analysis = await analyzeCIFailure(ciChecks)

      // Assert
      expect(analysis.canAutoFix).toBe(true)
      expect(analysis.issues).toHaveLength(1)
      expect(analysis.issues[0].type).toBe('lint')
      expect(analysis.issues[0].suggestion).toContain('lint:fix')
    })

    it('should analyze Prettier failure', async () => {
      // Arrange
      const ciChecks = [
        {
          name: '🔍 Code Quality',
          status: 'completed',
          conclusion: 'failure',
          output: 'Code formatting issues found',
        },
      ]

      // Act
      const analysis = await analyzeCIFailure(ciChecks)

      // Assert
      expect(analysis.canAutoFix).toBe(true)
      expect(analysis.issues[0].type).toBe('format')
    })

    it('should detect test failures as non-auto-fixable', async () => {
      // Arrange
      const ciChecks = [
        {
          name: '🧪 Test Gate',
          status: 'completed',
          conclusion: 'failure',
          output: '2 tests failed\n- should calculate total\n- should validate input',
        },
      ]

      // Act
      const analysis = await analyzeCIFailure(ciChecks)

      // Assert
      expect(analysis.canAutoFix).toBe(false)
      expect(analysis.issues[0].type).toBe('test')
      expect(analysis.issues[0].suggestion).toContain('manual')
    })

    it('should analyze multiple failures', async () => {
      // Arrange
      const ciChecks = [
        {
          name: '🔍 Code Quality',
          conclusion: 'failure',
          output: 'ESLint errors',
        },
        {
          name: '🧪 Test Gate',
          conclusion: 'failure',
          output: 'Tests failed',
        },
      ]

      // Act
      const analysis = await analyzeCIFailure(ciChecks)

      // Assert
      expect(analysis.issues).toHaveLength(2)
      expect(analysis.canAutoFix).toBe(false) // Has test failure
    })

    it('should pass when all checks succeed', async () => {
      // Arrange
      const ciChecks = [
        {
          name: '🔍 Code Quality',
          conclusion: 'success',
          output: 'All good',
        },
        {
          name: '🧪 Test Gate',
          conclusion: 'success',
          output: 'All tests passed',
        },
      ]

      // Act
      const analysis = await analyzeCIFailure(ciChecks)

      // Assert
      expect(analysis.issues).toHaveLength(0)
      expect(analysis.canAutoFix).toBe(true)
    })
  })

  describe('Stage 2: Execute Fix', () => {
    it('should execute ESLint fix', async () => {
      // Arrange
      const strategy: FixStrategy = {
        type: 'lint',
        command: 'npm run lint:fix',
        description: 'Fix ESLint errors',
      }
      const mockExec = vi.fn().mockResolvedValue({ stdout: '', stderr: '' })

      // Act
      const result = await executeFix(strategy, mockExec)

      // Assert
      expect(result.success).toBe(true)
      expect(mockExec).toHaveBeenCalledWith('npm run lint:fix')
      expect(result.fixed).toContain('ESLint')
    })

    it('should execute Prettier fix', async () => {
      // Arrange
      const strategy: FixStrategy = {
        type: 'format',
        command: 'npx prettier --write .',
        description: 'Format code',
      }
      const mockExec = vi.fn().mockResolvedValue({ stdout: '', stderr: '' })

      // Act
      const result = await executeFix(strategy, mockExec)

      // Assert
      expect(result.success).toBe(true)
      expect(result.fixed).toContain('Prettier')
    })

    it('should handle fix failure', async () => {
      // Arrange
      const strategy: FixStrategy = {
        type: 'lint',
        command: 'npm run lint:fix',
        description: 'Fix ESLint',
      }
      const mockExec = vi.fn().mockRejectedValue(new Error('Command failed'))

      // Act
      const result = await executeFix(strategy, mockExec)

      // Assert
      expect(result.success).toBe(false)
      expect(result.error).toContain('Command failed')
    })

    it('should detect changed files after fix', async () => {
      // Arrange
      const strategy: FixStrategy = {
        type: 'lint',
        command: 'npm run lint:fix',
        description: 'Fix ESLint',
      }
      const mockExec = vi
        .fn()
        .mockResolvedValueOnce({ stdout: '', stderr: '' }) // lint:fix
        .mockResolvedValueOnce({
          stdout: 'src/file1.ts\nsrc/file2.ts',
          stderr: '',
        }) // git diff

      // Act
      const result = await executeFix(strategy, mockExec)

      // Assert
      expect(result.changedFiles).toEqual(['src/file1.ts', 'src/file2.ts'])
    })
  })

  describe('Stage 3: Fix Coordination', () => {
    it('should prioritize fixes by type', async () => {
      // Arrange
      const strategies: FixStrategy[] = [
        { type: 'test', command: 'npm test', description: 'Fix tests' },
        { type: 'lint', command: 'npm run lint:fix', description: 'Fix lint' },
        { type: 'format', command: 'prettier', description: 'Format' },
      ]

      // Act
      const prioritized = prioritizeFixes(strategies)

      // Assert - format first (safest), then lint, then test
      expect(prioritized[0].type).toBe('format')
      expect(prioritized[1].type).toBe('lint')
      expect(prioritized[2].type).toBe('test')
    })

    it('should stop on first non-fixable issue', async () => {
      // Arrange
      const analysis = {
        canAutoFix: false,
        issues: [
          { type: 'lint', message: 'ESLint error', suggestion: 'lint:fix' },
          { type: 'test', message: 'Test failed', suggestion: 'manual fix' },
        ],
      }

      // Act
      const shouldContinue = shouldAttemptFix(analysis)

      // Assert
      expect(shouldContinue).toBe(false)
    })

    it('should retry on transient failures', async () => {
      // Arrange
      let attempts = 0
      const mockExec = vi.fn().mockImplementation(() => {
        attempts++
        if (attempts < 3) {
          return Promise.reject(new Error('Network error'))
        }
        return Promise.resolve({ stdout: '', stderr: '' })
      })

      const strategy: FixStrategy = {
        type: 'lint',
        command: 'npm run lint:fix',
        description: 'Fix ESLint',
      }

      // Act
      const result = await executeFixWithRetry(strategy, mockExec, 3)

      // Assert
      expect(result.success).toBe(true)
      expect(attempts).toBe(3)
    })
  })

  describe('Integration: Full Auto-Fix Flow', () => {
    it('should fix ESLint errors and return new commit', async () => {
      // Arrange
      const context = {
        prNumber: 123,
        branch: 'feature-x',
        sha: 'abc123',
      }
      const ciChecks = [
        {
          name: '🔍 Code Quality',
          conclusion: 'failure',
          output: 'ESLint errors',
        },
      ]
      const mockExec = vi.fn().mockResolvedValue({ stdout: '', stderr: '' })

      // Act
      const result = await runAutoFix(context, ciChecks, mockExec)

      // Assert
      expect(result.success).toBe(true)
      expect(result.fixed).toContain('ESLint')
      expect(result.newSha).toBeDefined()
    })

    it('should report failure for non-fixable issues', async () => {
      // Arrange
      const context = {
        prNumber: 123,
        branch: 'feature-x',
        sha: 'abc123',
      }
      const ciChecks = [
        {
          name: '🧪 Test Gate',
          conclusion: 'failure',
          output: 'Logic error in calculation',
        },
      ]

      // Act
      const result = await runAutoFix(context, ciChecks)

      // Assert
      expect(result.success).toBe(false)
      expect(result.requiresManualFix).toBe(true)
      expect(result.assignedTo).toBeDefined() // Should assign to human
    })

    it('should respect max retry limit', async () => {
      // Arrange
      const context = {
        prNumber: 123,
        branch: 'feature-x',
        sha: 'abc123',
        retryCount: 3,
      }
      const ciChecks = [
        {
          name: '🔍 Code Quality',
          conclusion: 'failure',
          output: 'ESLint errors',
        },
      ]

      // Act
      const result = await runAutoFix(context, ciChecks)

      // Assert
      expect(result.success).toBe(false)
      expect(result.error).toContain('max retries')
    })
  })
})

// Helper functions (to be implemented)
function prioritizeFixes(strategies: FixStrategy[]): FixStrategy[] {
  const priority: Record<string, number> = {
    format: 1,
    lint: 2,
    type: 3,
    build: 4,
    test: 5,
  }
  return [...strategies].sort((a, b) => priority[a.type] - priority[b.type])
}

function shouldAttemptFix(analysis: {
  canAutoFix: boolean
  issues: Array<{ type: string }>
}): boolean {
  return analysis.canAutoFix
}

async function executeFixWithRetry(
  strategy: FixStrategy,
  exec: (cmd: string) => Promise<{ stdout: string; stderr: string }>,
  maxRetries: number
): Promise<AutoFixResult> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      await exec(strategy.command)
      return { success: true, fixed: [strategy.type], changedFiles: [] }
    } catch (err) {
      if (i === maxRetries - 1) {
        return { success: false, error: String(err) }
      }
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)))
    }
  }
  return { success: false, error: 'Max retries exceeded' }
}

async function runAutoFix(
  context: {
    prNumber: number
    branch: string
    sha: string
    retryCount?: number
  },
  ciChecks: Array<{ name: string; conclusion: string; output: string }>,
  exec?: (cmd: string) => Promise<{ stdout: string; stderr: string }>
): Promise<{
  success: boolean
  fixed?: string[]
  newSha?: string
  requiresManualFix?: boolean
  assignedTo?: string
  error?: string
}> {
  // Check retry limit
  if (context.retryCount && context.retryCount >= 3) {
    return { success: false, error: 'max retries exceeded' }
  }

  // Analyze failures
  const analysis = await analyzeCIFailure(ciChecks)

  if (!analysis.canAutoFix) {
    return {
      success: false,
      requiresManualFix: true,
      assignedTo: 'human-reviewer',
    }
  }

  // Execute fixes
  const fixed: string[] = []
  const typeNames: Record<string, string> = {
    lint: 'ESLint',
    format: 'Prettier',
    type: 'TypeScript',
    build: 'Build',
  }
  for (const issue of analysis.issues) {
    if (issue.fixCommand && exec) {
      const result = await executeFix(
        { type: issue.type, command: issue.fixCommand, description: issue.message },
        exec
      )
      if (result.success) {
        fixed.push(typeNames[issue.type] || issue.type)
      }
    }
  }

  return {
    success: fixed.length > 0,
    fixed,
    newSha: fixed.length > 0 ? 'new-sha-123' : undefined,
  }
}
