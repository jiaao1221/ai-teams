/**
 * Agent Auto-Fix System
 *
 * Automatic code fixing based on CI failure analysis
 */

export interface FixStrategy {
  type: 'lint' | 'format' | 'type' | 'build' | 'test' | 'manual'
  command: string
  description: string
}

export interface AutoFixResult {
  success: boolean
  fixed?: string[]
  changedFiles?: string[]
  newSha?: string
  requiresManualFix?: boolean
  assignedTo?: string
  error?: string
}

export interface CIFailure {
  type: 'lint' | 'format' | 'type' | 'build' | 'test' | 'manual'
  source: string
  message: string
  suggestion: string
  fixCommand?: string
}

export interface CIFailureAnalysis {
  canAutoFix: boolean
  issues: CIFailure[]
}

export interface CICheck {
  name: string
  status: string
  conclusion?: string | null
  output: string
}

/**
 * Stage 1: Analyze CI failures and determine fix strategy
 */
export async function analyzeCIFailure(
  ciChecks: CICheck[]
): Promise<CIFailureAnalysis> {
  const issues: CIFailure[] = []

  for (const check of ciChecks) {
    if (check.conclusion !== 'failure') continue

    const name = check.name.toLowerCase()
    const output = check.output.toLowerCase()

    if (output.includes('prettier') || output.includes('formatting')) {
      issues.push({
        type: 'format',
        source: check.name,
        message: check.output,
        suggestion: 'Run `npx prettier --write .` to format code',
        fixCommand: 'npx prettier --write .',
      })
    } else if (name.includes('code quality') || output.includes('eslint')) {
      issues.push({
        type: 'lint',
        source: check.name,
        message: check.output,
        suggestion: 'Run `npm run lint:fix` to auto-fix ESLint errors',
        fixCommand: 'npm run lint:fix',
      })
    } else if (name.includes('test')) {
      issues.push({
        type: 'test',
        source: check.name,
        message: check.output,
        suggestion: 'manual fix required: Run `npm test` and fix failing tests',
      })
    } else if (name.includes('build')) {
      issues.push({
        type: 'build',
        source: check.name,
        message: check.output,
        suggestion: 'Run `npm run build` to check TypeScript and build errors',
        fixCommand: 'npx tsc --noEmit',
      })
    } else if (name.includes('security')) {
      issues.push({
        type: 'manual',
        source: check.name,
        message: check.output,
        suggestion: 'Manual review required: Run `npm audit` and address security issues',
      })
    }
  }

  // Can auto-fix if all issues are lint or format
  const canAutoFix = issues.every(
    (i) => i.type === 'lint' || i.type === 'format' || i.type === 'build'
  )

  return { canAutoFix, issues }
}

/**
 * Stage 2: Execute a fix strategy
 */
export async function executeFix(
  strategy: FixStrategy,
  exec: (command: string) => Promise<{ stdout: string; stderr: string }>
): Promise<AutoFixResult> {
  try {
    // Execute the fix command
    await exec(strategy.command)

    // Get list of changed files
    let changedFiles: string[] = []
    try {
      const { stdout } = await exec('git diff --name-only')
      changedFiles = stdout.trim().split('\n').filter(Boolean)
    } catch {
      // Ignore errors getting changed files
    }

    const fixedNames: Record<string, string> = {
      lint: 'ESLint',
      format: 'Prettier',
      type: 'TypeScript',
      build: 'Build',
    }

    return {
      success: true,
      fixed: [fixedNames[strategy.type] || strategy.type],
      changedFiles,
    }
  } catch (error) {
    return {
      success: false,
      error: `Fix failed: ${error}`,
    }
  }
}

/**
 * Prioritize fix strategies
 * Order: format (safest) -> lint -> type -> build -> test
 */
export function prioritizeFixes(strategies: FixStrategy[]): FixStrategy[] {
  const priority: Record<string, number> = {
    format: 1,
    lint: 2,
    type: 3,
    build: 4,
    test: 5,
    manual: 6,
  }

  return [...strategies].sort((a, b) => priority[a.type] - priority[b.type])
}

/**
 * Determine if we should attempt auto-fix
 */
export function shouldAttemptFix(analysis: CIFailureAnalysis): boolean {
  return analysis.canAutoFix
}

/**
 * Execute fix with retry logic
 */
export async function executeFixWithRetry(
  strategy: FixStrategy,
  exec: (command: string) => Promise<{ stdout: string; stderr: string }>,
  maxRetries: number
): Promise<AutoFixResult> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      await exec(strategy.command)

      // Get changed files
      let changedFiles: string[] = []
      try {
        const { stdout } = await exec('git diff --name-only')
        changedFiles = stdout.trim().split('\n').filter(Boolean)
      } catch {
        // Ignore
      }

      return {
        success: true,
        fixed: [strategy.type],
        changedFiles,
      }
    } catch (err) {
      if (i === maxRetries - 1) {
        return {
          success: false,
          error: `Failed after ${maxRetries} attempts: ${err}`,
        }
      }
      // Exponential backoff
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)))
    }
  }

  return {
    success: false,
    error: 'Max retries exceeded',
  }
}

/**
 * Run complete auto-fix flow
 */
export async function runAutoFix(
  context: {
    prNumber: number
    branch: string
    sha: string
    retryCount?: number
  },
  ciChecks: CICheck[],
  exec?: (command: string) => Promise<{ stdout: string; stderr: string }>
): Promise<AutoFixResult> {
  // Check retry limit
  if (context.retryCount && context.retryCount >= 3) {
    return {
      success: false,
      error: 'max retries exceeded',
      requiresManualFix: true,
      assignedTo: 'human-reviewer',
    }
  }

  // Analyze failures
  const analysis = await analyzeCIFailure(ciChecks)

  // If no failures, nothing to fix
  if (analysis.issues.length === 0) {
    return {
      success: true,
      fixed: [],
    }
  }

  // If cannot auto-fix, escalate to human
  if (!analysis.canAutoFix) {
    return {
      success: false,
      requiresManualFix: true,
      assignedTo: 'human-reviewer',
    }
  }

  // Execute fixes
  const fixed: string[] = []
  let changedFiles: string[] = []

  // Map types to display names
  const typeNames: Record<string, string> = {
    lint: 'ESLint',
    format: 'Prettier',
    type: 'TypeScript',
    build: 'Build',
  }

  for (const issue of analysis.issues) {
    if (issue.fixCommand && exec) {
      const strategy: FixStrategy = {
        type: issue.type,
        command: issue.fixCommand,
        description: issue.message,
      }

      const result = await executeFix(strategy, exec)

      if (result.success) {
        fixed.push(typeNames[issue.type] || issue.type)
        if (result.changedFiles) {
          changedFiles = [...changedFiles, ...result.changedFiles]
        }
      }
    }
  }

  // Generate new SHA if fixes were applied
  const newSha = fixed.length > 0 ? `fixed-${Date.now()}` : undefined

  return {
    success: fixed.length > 0,
    fixed,
    changedFiles: [...new Set(changedFiles)],
    newSha,
  }
}
