import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { GitTool } from '@/lib/agents/tools/git'
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { execSync } from 'child_process'
import { join } from 'path'
import { tmpdir } from 'os'

describe('GitTool', () => {
  let tool: GitTool
  let workDir: string

  beforeEach(() => {
    workDir = mkdtempSync(join(tmpdir(), 'git-test-'))
    execSync('git init', { cwd: workDir })
    execSync('git config user.email "test@test.com"', { cwd: workDir })
    execSync('git config user.name "Test"', { cwd: workDir })
    writeFileSync(join(workDir, 'README.md'), '# Test')
    execSync('git add . && git commit -m "init"', { cwd: workDir })
    tool = new GitTool()
  })

  afterEach(() => { rmSync(workDir, { recursive: true, force: true }) })

  it('has correct tool definition', () => {
    expect(tool.name).toBe('git')
    expect(tool.definition.parameters.properties).toHaveProperty('command')
  })

  it('executes git status', async () => {
    const result = await tool.execute({ command: 'status' }, workDir)
    expect(result).toContain('nothing to commit')
  })

  it('creates a branch', async () => {
    await tool.execute({ command: 'checkout -b feature/test' }, workDir)
    const branch = await tool.execute({ command: 'branch --show-current' }, workDir)
    expect(branch.trim()).toBe('feature/test')
  })

  it('commits changes', async () => {
    writeFileSync(join(workDir, 'new.txt'), 'hello')
    await tool.execute({ command: 'add new.txt' }, workDir)
    await tool.execute({ command: 'commit -m "add new file"' }, workDir)
    const log = await tool.execute({ command: 'log --oneline -1' }, workDir)
    expect(log).toContain('add new file')
  })

  it('shows diff', async () => {
    writeFileSync(join(workDir, 'README.md'), '# Updated')
    const result = await tool.execute({ command: 'diff' }, workDir)
    expect(result).toContain('Updated')
  })

  it('rejects dangerous commands', async () => {
    const result = await tool.execute({ command: 'push --force' }, workDir)
    expect(result).toContain('blocked')
  })

  it('rejects non-git commands', async () => {
    const result = await tool.execute({ command: 'rm -rf /' }, workDir)
    expect(result).toContain('blocked')
  })
})
