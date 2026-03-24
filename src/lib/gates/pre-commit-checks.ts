/**
 * Pre-commit Hook Checks
 *
 * Core logic for pre-commit hooks
 * Implements: line count limit, ESLint, Prettier, Secret detection
 */

export interface PreCommitResult {
  passed: boolean
  message: string
  suggestion?: string
  errors?: string[]
  findings?: string[]
  fixed?: boolean
  skipped?: boolean
  totalLines?: number
}

export interface StagedFile {
  path: string
  added: number
  deleted: number
}

export interface FileContent {
  path: string
  content: string
}

export interface ExecFunction {
  (command: string, options?: { cwd?: string }): Promise<{ stdout: string; stderr: string }>
}

const MAX_LINES = 500

/**
 * Stage 0: Check total lines changed
 * Counts added lines only (not deleted, as they represent removed code)
 */
export async function checkLineCount(stagedFiles: StagedFile[]): Promise<PreCommitResult> {
  // Calculate total lines (added only, not deleted)
  const totalLines = stagedFiles.reduce((sum, file) => sum + file.added, 0)

  if (totalLines > MAX_LINES) {
    return {
      passed: false,
      totalLines,
      message: `❌ Commit size limit exceeded! Changed lines: ${totalLines} (max allowed: ${MAX_LINES})`,
      suggestion: `git add -p              # 交互式选择部分修改`,
    }
  }

  return {
    passed: true,
    totalLines,
    message: `✅ Code change size: ${totalLines} lines (limit: ${MAX_LINES})`,
  }
}

/**
 * Stage 1: Run ESLint
 */
export async function runESLint(
  files: string[],
  exec: ExecFunction,
  options: { fix?: boolean } = {}
): Promise<PreCommitResult> {
  try {
    const fixFlag = options.fix ? ' --fix' : ''
    const fileList = files.join(' ')

    await exec(`npx eslint${fixFlag} ${fileList}`, { cwd: process.cwd() })

    return {
      passed: true,
      message: '✅ ESLint passed',
      errors: [],
      fixed: options.fix,
    }
  } catch (error) {
    const execError = error as { stdout?: string; stderr?: string; exitCode?: number }
    const stdout = execError.stdout || ''
    const errors = parseESLintOutput(stdout)

    return {
      passed: false,
      message: `❌ ESLint found ${errors.length} error(s)`,
      errors,
      fixed: false,
    }
  }
}

/**
 * Stage 2: Run Prettier check
 */
export async function runPrettier(
  files: string[],
  exec: ExecFunction
): Promise<PreCommitResult> {
  try {
    const fileList = files.join(' ')
    await exec(`npx prettier --check ${fileList}`, { cwd: process.cwd() })

    return {
      passed: true,
      message: '✅ Code formatting passed',
    }
  } catch {
    return {
      passed: false,
      message: '❌ Code formatting issues found',
      suggestion: 'Run: npx prettier --write <files>',
    }
  }
}

/**
 * Stage 3: Check for secrets
 */
export async function checkSecrets(files: FileContent[]): Promise<PreCommitResult> {
  const findings: string[] = []
  let skippedFiles = 0

  for (const file of files) {
    // Skip test files
    if (file.path.match(/\.(test|spec)\./)) {
      skippedFiles++
      continue
    }

    // Check for hardcoded secrets
    const secretPatterns = [
      { pattern: /password\s*=\s*["']([^"']{8,})["']/gi, type: 'password' },
      { pattern: /secret\s*=\s*["']([^"']{8,})["']/gi, type: 'secret' },
      { pattern: /token\s*=\s*["']([^"']{8,})["']/gi, type: 'token' },
      { pattern: /api[_-]?key\s*=\s*["']([^"']{8,})["']/gi, type: 'api_key' },
    ]

    for (const { pattern, type } of secretPatterns) {
      let match
      while ((match = pattern.exec(file.content)) !== null) {
        // Skip if it looks like an environment variable reference
        const beforeMatch = file.content.substring(Math.max(0, match.index - 50), match.index)
        if (beforeMatch.includes('process.env') || beforeMatch.includes('getEnv')) {
          continue
        }

        findings.push(`${file.path}: Potential hardcoded ${type}`)
      }
    }
  }

  if (findings.length > 0) {
    return {
      passed: false,
      message: `⚠️ Found ${findings.length} potential secret(s)`,
      findings,
      suggestion: 'Use environment variables or a secrets manager',
      skipped: skippedFiles > 0,
    }
  }

  return {
    passed: true,
    message: '✅ No obvious secrets found',
    findings: [],
    skipped: skippedFiles > 0,
  }
}

/**
 * Parse ESLint output to extract errors
 */
function parseESLintOutput(stdout: string): string[] {
  const errors: string[] = []
  const lines = stdout.split('\n')

  for (const line of lines) {
    // Match various ESLint error formats
    // Format 1: /path/file.ts:10:5 error message rule
    // Format 2: 10:5  error  message  rule (from test)
    const match = line.match(/^(?:\s*.+?)?[:\s]*(\d+):(\d+)\s+(error|warning)\s+(.+?)(?:\s+\S+)?$/)
    if (match) {
      const [, lineNum, col, severity, message] = match
      errors.push(`${lineNum}:${col} ${severity} ${message.trim()}`)
    }
  }

  return errors
}
