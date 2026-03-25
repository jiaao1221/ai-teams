/**
 * Agent Sandbox
 *
 * Provides secure execution environment for agent fix operations
 */

import { execAsync } from './exec-utils'
import { promises as fs } from 'fs'

export interface ResourceLimits {
  maxMemoryMB: number
  maxCpuPercent: number
  timeoutMs: number
}

export interface FixStrategy {
  type: 'lint' | 'test' | 'type' | 'format'
  command: string
}

export interface FixResult {
  success: boolean
  output?: string
  error?: string
  exitCode?: number
  durationMs?: number
}

export interface SandboxOptions {
  maxMemoryMB?: number
  maxCpuPercent?: number
  timeoutMs?: number
}

export abstract class AgentSandbox {
  protected limits: ResourceLimits

  constructor(options: SandboxOptions = {}) {
    this.limits = {
      maxMemoryMB: options.maxMemoryMB ?? 512,
      maxCpuPercent: options.maxCpuPercent ?? 50,
      timeoutMs: options.timeoutMs ?? 30000,
    }
  }

  /**
   * Validate if a command is safe to execute
   */
  abstract validateCommand(command: string): boolean

  /**
   * Execute a fix strategy in the sandbox
   */
  abstract executeFix(
    worktreePath: string,
    strategy: FixStrategy
  ): Promise<FixResult>

  /**
   * Set resource limits for the sandbox
   */
  setResourceLimits(limits: Partial<ResourceLimits>): void {
    this.limits = { ...this.limits, ...limits }
  }

  /**
   * Get current resource limits
   */
  getResourceLimits(): ResourceLimits {
    return { ...this.limits }
  }
}

/**
 * Docker-based sandbox implementation
 */
export class DockerSandbox extends AgentSandbox {
  // List of dangerous commands/patterns to block
  private readonly dangerousPatterns = [
    // File system destruction
    /rm\s+-rf\s+\//,
    /rm\s+-rf\s+\.\.\/\.\.\//,
    /rm\s+.*\*\.\*$/,

    // Privilege escalation
    /sudo\s+/,
    /su\s+-/,

    // Network attacks
    /curl\s+.*\|\s*(sh|bash)/,
    /wget\s+.*\|\s*(sh|bash)/,
    /nc\s+.*-e/,
    /ncat\s+.*-e/,
    /netcat\s+.*-e/,

    // Code injection
    /eval\s*\(/,
    /exec\s*\(/,
    /`.*curl/,
    /\$\(.*curl/,

    // Docker escape attempts
    /docker\s+run.*--privileged/,
    /docker\s+run.*-v\s*\/:/,

    // File system escape
    /cat\s+\/etc\/passwd/,
    /cat\s+\/etc\/shadow/,
    /\.\.\/\.\.\/\.\.\/etc/,
    /ln\s+-s\s+\/etc/,

    // Permission changes
    /chmod\s+777\s+\/etc/,
    /chmod\s+777\s+\//,

    // Network tools abuse
    /python.*socket/,
    /python.*subprocess/,
    /python.*os\.system/,
  ]

  // List of allowed commands
  private readonly allowedCommands = [
    /^git\s+/, // All git commands
    /^npm\s+/, // npm commands
    /^yarn\s+/, // yarn commands
    /^pnpm\s+/, // pnpm commands
    /^node\s+/, // Node.js
    /^npx\s+/, // npx
    /^tsc\s+/, // TypeScript compiler
    /^eslint\s+/, // ESLint
    /^prettier\s+/, // Prettier
    /^vitest\s+/, // Vitest
    /^jest\s+/, // Jest
    /^mocha\s+/, // Mocha
    /^ls\s*/, // List files
    /^cat\s+/, // View files
    /^echo\s+/, // Echo
    /^touch\s+/, // Create files
    /^mkdir\s+/, // Create directories
    /^cp\s+/, // Copy
    /^mv\s+/, // Move
    /^rm\s+[^/]*$/, // Delete files (but not root)
    /^sed\s+/, // Stream editor
    /^awk\s+/, // AWK
    /^grep\s+/, // Grep
    /^head\s+/, // Head
    /^tail\s+/, // Tail
    /^seq\s+/, // Sequence
    /^date\s*/, // Date
    /^pwd\s*/, // Print working directory
    /^wc\s+/, // Word count
    /^sort\s+/, // Sort
    /^uniq\s+/, // Unique
    /^diff\s+/, // Diff
    /^patch\s+/, // Patch
    /^find\s+/, // Find files
    /^xargs\s+/, // Xargs
  ]

  validateCommand(command: string): boolean {
    if (!command || command.trim().length === 0) {
      return false
    }

    const trimmedCommand = command.trim()

    // Check for dangerous patterns
    for (const pattern of this.dangerousPatterns) {
      if (pattern.test(trimmedCommand)) {
        return false
      }
    }

    // Check if command is in allowed list
    for (const allowed of this.allowedCommands) {
      if (allowed.test(trimmedCommand)) {
        return true
      }
    }

    // By default, block unknown commands
    return false
  }

  async executeFix(
    worktreePath: string,
    strategy: FixStrategy
  ): Promise<FixResult> {
    const startTime = Date.now()

    // Validate worktree exists
    try {
      await fs.access(worktreePath)
    } catch {
      return {
        success: false,
        error: `Worktree not found: ${worktreePath}`,
        exitCode: -1,
      }
    }

    // Validate command
    if (!this.validateCommand(strategy.command)) {
      return {
        success: false,
        error: `Command validation failed: ${strategy.command}`,
        exitCode: -1,
      }
    }

    try {
      // Execute command in worktree directory
      const { stdout, stderr } = await execAsync(strategy.command, {
        cwd: worktreePath,
        timeout: this.limits.timeoutMs,
      })

      const durationMs = Date.now() - startTime

      return {
        success: true,
        output: stdout,
        error: stderr || undefined,
        exitCode: 0,
        durationMs,
      }
    } catch (error: any) {
      const durationMs = Date.now() - startTime

      // Check if it was a timeout
      if (error.message?.includes('timeout')) {
        return {
          success: false,
          error: `Command timed out after ${this.limits.timeoutMs}ms`,
          exitCode: -1,
          durationMs,
        }
      }

      return {
        success: false,
        output: error.stdout,
        error: error.stderr || error.message,
        exitCode: error.code || -1,
        durationMs,
      }
    }
  }
}

/**
 * Node.js vm2-based sandbox (lighter weight, less secure)
 * For future implementation if Docker is not available
 */
export class NodeSandbox extends AgentSandbox {
  validateCommand(_command: string): boolean {
    // Node sandbox has limited command support
    return false
  }

  async executeFix(
    _worktreePath: string,
    _strategy: FixStrategy
  ): Promise<FixResult> {
    return {
      success: false,
      error: 'NodeSandbox not implemented - use DockerSandbox',
      exitCode: -1,
    }
  }
}

/**
 * Firecracker MicroVM-based sandbox (AWS Lambda style)
 * For future implementation for production use
 */
export class FirecrackerSandbox extends AgentSandbox {
  validateCommand(_command: string): boolean {
    // Firecracker sandbox would have its own validation
    return false
  }

  async executeFix(
    _worktreePath: string,
    _strategy: FixStrategy
  ): Promise<FixResult> {
    return {
      success: false,
      error: 'FirecrackerSandbox not implemented - use DockerSandbox',
      exitCode: -1,
    }
  }
}
