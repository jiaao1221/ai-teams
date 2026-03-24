/**
 * Process execution utilities for git commands
 */

import { exec } from 'child_process'
import { promisify } from 'util'

export const execAsync = promisify(exec)

export interface ExecResult {
  stdout: string
  stderr: string
  exitCode: number
}

export async function execWithTimeout(
  command: string,
  options: {
    cwd?: string
    timeoutMs?: number
    env?: Record<string, string>
  } = {}
): Promise<ExecResult> {
  const { cwd, timeoutMs = 30000, env } = options

  return new Promise((resolve, reject) => {
    const child = exec(
      command,
      {
        cwd,
        timeout: timeoutMs,
        env: { ...process.env, ...env },
      },
      (error, stdout, stderr) => {
        if (error) {
          reject(
            new Error(
              `Command failed: ${command}\nExit code: ${error.code}\nError: ${error.message}\nStderr: ${stderr}`
            )
          )
          return
        }
        resolve({
          stdout: stdout.trim(),
          stderr: stderr.trim(),
          exitCode: 0,
        })
      }
    )
  })
}
