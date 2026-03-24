/**
 * Git Command Runner Tests - TDD
 *
 * Test-driven development for local git operations
 * Red-Green-Refactor cycle
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { GitCommandRunner } from '../../src/lib/gates/git-command-runner'
import { promises as fs } from 'fs'
import { join } from 'path'
import { execAsync } from '../../src/lib/gates/exec-utils'

describe('GitCommandRunner', () => {
  let runner: GitCommandRunner
  let testRepoPath: string

  beforeEach(async () => {
    // Create a temporary test repository
    testRepoPath = `/tmp/test-git-runner-${Date.now()}`
    await fs.mkdir(testRepoPath, { recursive: true })

    // Initialize git repo
    await execAsync('git init --initial-branch=main', { cwd: testRepoPath })
    await execAsync('git config user.email "test@test.com"', { cwd: testRepoPath })
    await execAsync('git config user.name "Test"', { cwd: testRepoPath })

    // Create initial commit
    await fs.writeFile(join(testRepoPath, 'README.md'), '# Test Repo')
    await execAsync('git add README.md', { cwd: testRepoPath })
    await execAsync('git commit -m "Initial commit"', { cwd: testRepoPath })

    runner = new GitCommandRunner(testRepoPath)
  })

  afterEach(async () => {
    // Cleanup
    try {
      await fs.rm(testRepoPath, { recursive: true, force: true })
    } catch {
      // Ignore cleanup errors
    }
  })

  describe('Stage 1: Basic Git Operations', () => {
    it('should add files to staging area', async () => {
      // Arrange
      await fs.writeFile(join(testRepoPath, 'new-file.ts'), 'console.log("test")')

      // Act
      await runner.add(['new-file.ts'])

      // Assert
      const { stdout } = await execAsync('git diff --cached --name-only', { cwd: testRepoPath })
      expect(stdout).toContain('new-file.ts')
    })

    it('should add multiple files at once', async () => {
      // Arrange
      await fs.writeFile(join(testRepoPath, 'file1.ts'), 'export const a = 1')
      await fs.writeFile(join(testRepoPath, 'file2.ts'), 'export const b = 2')

      // Act
      await runner.add(['file1.ts', 'file2.ts'])

      // Assert
      const { stdout } = await execAsync('git diff --cached --name-only', { cwd: testRepoPath })
      expect(stdout).toContain('file1.ts')
      expect(stdout).toContain('file2.ts')
    })

    it('should add all files with "."', async () => {
      // Arrange
      await fs.writeFile(join(testRepoPath, 'file1.ts'), 'export const a = 1')
      await fs.writeFile(join(testRepoPath, 'file2.ts'), 'export const b = 2')

      // Act
      await runner.add(['.'])

      // Assert
      const { stdout } = await execAsync('git diff --cached --name-only', { cwd: testRepoPath })
      expect(stdout).toContain('file1.ts')
      expect(stdout).toContain('file2.ts')
    })

    it('should commit with message', async () => {
      // Arrange
      await fs.writeFile(join(testRepoPath, 'feature.ts'), 'export function feature() {}')
      await execAsync('git add feature.ts', { cwd: testRepoPath })

      // Act
      const sha = await runner.commit('Add feature')

      // Assert
      expect(sha).toBeDefined()
      expect(sha.length).toBe(40) // Full SHA length

      const { stdout } = await execAsync('git log -1 --pretty=format:%s', { cwd: testRepoPath })
      expect(stdout).toBe('Add feature')
    })

    it('should commit with author', async () => {
      // Arrange
      await fs.writeFile(join(testRepoPath, 'feature.ts'), 'export function feature() {}')
      await execAsync('git add feature.ts', { cwd: testRepoPath })

      // Act
      await runner.commit('Add feature', { author: 'AI Agent <ai@example.com>' })

      // Assert
      const { stdout: authorName } = await execAsync('git log -1 --pretty=format:%an', { cwd: testRepoPath })
      const { stdout: authorEmail } = await execAsync('git log -1 --pretty=format:%ae', { cwd: testRepoPath })
      expect(authorName.trim()).toBe('AI Agent')
      expect(authorEmail.trim()).toBe('ai@example.com')
    })

    it('should get current branch name', async () => {
      // Act
      const branch = await runner.getCurrentBranch()

      // Assert
      expect(branch).toBe('main')
    })

    it('should get last commit SHA', async () => {
      // Act
      const sha = await runner.getLastCommitSha()

      // Assert
      expect(sha).toBeDefined()
      expect(sha.length).toBe(40)
    })
  })

  describe('Stage 2: Remote Operations', () => {
    it('should fetch from remote', async () => {
      // Create a "remote" repo with a proper main branch
      const remotePath = `/tmp/test-remote-${Date.now()}`
      await fs.mkdir(remotePath, { recursive: true })
      // Create a regular repo first, make a commit, then clone as bare
      await execAsync('git init --initial-branch=main', { cwd: remotePath })
      await execAsync('git config user.email "remote@test.com"', { cwd: remotePath })
      await execAsync('git config user.name "Remote"', { cwd: remotePath })
      await fs.writeFile(join(remotePath, 'init.txt'), 'init')
      await execAsync('git add init.txt', { cwd: remotePath })
      await execAsync('git commit -m "Remote init"', { cwd: remotePath })

      // Add remote to test repo
      await execAsync(`git remote add origin ${remotePath}`, { cwd: testRepoPath })

      try {
        // Act - should not throw
        await runner.fetch('origin')

        // Assert - fetch completed without error
        const { stdout } = await execAsync('git remote -v', { cwd: testRepoPath })
        expect(stdout).toContain('origin')
      } finally {
        await fs.rm(remotePath, { recursive: true, force: true })
      }
    })

    it('should push to remote', async () => {
      // Create a bare "remote" repo (proper way to set up a remote)
      const remotePath = `/tmp/test-remote-${Date.now()}`
      await fs.mkdir(remotePath, { recursive: true })
      await execAsync('git init --bare', { cwd: remotePath })

      // Add remote to test repo
      await execAsync(`git remote add origin ${remotePath}`, { cwd: testRepoPath })

      try {
        // Act
        await runner.push('origin', 'main')

        // Assert - check remote has the commit (use main branch explicitly for bare repo)
        const { stdout } = await execAsync('git log -1 --pretty=format:%s main', { cwd: remotePath })
        expect(stdout).toContain('Initial commit')
      } finally {
        await fs.rm(remotePath, { recursive: true, force: true })
      }
    })

    it('should create and push new branch', async () => {
      // Create a bare "remote" repo
      const remotePath = `/tmp/test-remote-${Date.now()}`
      await fs.mkdir(remotePath, { recursive: true })
      await execAsync('git init --bare', { cwd: remotePath })

      // Add remote and push main first
      await execAsync(`git remote add origin ${remotePath}`, { cwd: testRepoPath })
      await execAsync('git push origin main', { cwd: testRepoPath })

      // Create and checkout new branch
      await execAsync('git checkout -b feature-branch', { cwd: testRepoPath })
      await fs.writeFile(join(testRepoPath, 'feature.ts'), 'export const feature = 1')
      await execAsync('git add .', { cwd: testRepoPath })
      await execAsync('git commit -m "Feature commit"', { cwd: testRepoPath })

      try {
        // Act
        await runner.push('origin', 'feature-branch')

        // Assert
        const { stdout } = await execAsync('git branch -a', { cwd: remotePath })
        expect(stdout).toContain('feature-branch')
      } finally {
        await fs.rm(remotePath, { recursive: true, force: true })
      }
    })
  })

  describe('Stage 3: Rebase Operations', () => {
    it('should rebase successfully when no conflicts', async () => {
      // Create a feature branch
      await execAsync('git checkout -b feature', { cwd: testRepoPath })
      await fs.writeFile(join(testRepoPath, 'feature.ts'), 'export const feature = 1')
      await execAsync('git add .', { cwd: testRepoPath })
      await execAsync('git commit -m "Feature commit"', { cwd: testRepoPath })

      // Go back to main and add another commit
      await execAsync('git checkout main', { cwd: testRepoPath })
      await fs.writeFile(join(testRepoPath, 'main-update.ts'), 'export const update = 1')
      await execAsync('git add .', { cwd: testRepoPath })
      await execAsync('git commit -m "Main update"', { cwd: testRepoPath })

      // Go back to feature and rebase
      await execAsync('git checkout feature', { cwd: testRepoPath })

      // Act
      const result = await runner.rebase('main')

      // Assert
      expect(result.success).toBe(true)
      expect(result.hasConflicts).toBe(false)

      // Verify feature now includes main's commits
      const { stdout } = await execAsync('git log --oneline', { cwd: testRepoPath })
      expect(stdout).toContain('Feature commit')
      expect(stdout).toContain('Main update')
    })

    it('should detect conflicts during rebase', async () => {
      // Create a file in main
      await fs.writeFile(join(testRepoPath, 'shared.ts'), 'export const value = "main"')
      await execAsync('git add .', { cwd: testRepoPath })
      await execAsync('git commit -m "Add shared file"', { cwd: testRepoPath })

      // Create a feature branch and modify the file
      await execAsync('git checkout -b feature', { cwd: testRepoPath })
      await fs.writeFile(join(testRepoPath, 'shared.ts'), 'export const value = "feature"')
      await execAsync('git add .', { cwd: testRepoPath })
      await execAsync('git commit -m "Feature change"', { cwd: testRepoPath })

      // Go back to main and modify the same file
      await execAsync('git checkout main', { cwd: testRepoPath })
      await fs.writeFile(join(testRepoPath, 'shared.ts'), 'export const value = "main updated"')
      await execAsync('git add .', { cwd: testRepoPath })
      await execAsync('git commit -m "Main update"', { cwd: testRepoPath })

      // Go back to feature and rebase
      await execAsync('git checkout feature', { cwd: testRepoPath })

      // Act
      const result = await runner.rebase('main')

      // Assert - the rebase function handles abort internally
      expect(result.success).toBe(false)
      expect(result.hasConflicts).toBe(true)
    })

    it('should check for conflicts', async () => {
      // First verify no conflicts in clean state
      const noConflicts = await runner.hasConflicts()
      expect(noConflicts).toBe(false)

      // Create a conflicting situation
      await fs.writeFile(join(testRepoPath, 'shared.ts'), 'export const value = "main"')
      await execAsync('git add .', { cwd: testRepoPath })
      await execAsync('git commit -m "Add shared file"', { cwd: testRepoPath })

      await execAsync('git checkout -b feature', { cwd: testRepoPath })
      await fs.writeFile(join(testRepoPath, 'shared.ts'), 'export const value = "feature"')
      await execAsync('git add .', { cwd: testRepoPath })
      await execAsync('git commit -m "Feature change"', { cwd: testRepoPath })

      await execAsync('git checkout main', { cwd: testRepoPath })
      await fs.writeFile(join(testRepoPath, 'shared.ts'), 'export const value = "main updated"')
      await execAsync('git add .', { cwd: testRepoPath })
      await execAsync('git commit -m "Main update"', { cwd: testRepoPath })

      await execAsync('git checkout feature', { cwd: testRepoPath })

      // Start a rebase but don't finish it (manually to test hasConflicts detection)
      try {
        await execAsync('git rebase main', { cwd: testRepoPath })
      } catch {
        // Expected to fail due to conflict
      }

      // Act
      const hasConflicts = await runner.hasConflicts()

      // Assert
      expect(hasConflicts).toBe(true)

      // Cleanup
      await execAsync('git rebase --abort', { cwd: testRepoPath })
    })

    it('should return no conflicts when clean', async () => {
      // Act
      const hasConflicts = await runner.hasConflicts()

      // Assert
      expect(hasConflicts).toBe(false)
    })
  })

  describe('Stage 4: Status and Changes', () => {
    it('should get uncommitted changes', async () => {
      // Arrange
      // Create a tracked file first for unstaged test
      await fs.writeFile(join(testRepoPath, 'tracked.ts'), 'original')
      await execAsync('git add tracked.ts', { cwd: testRepoPath })
      await execAsync('git commit -m "Add tracked file"', { cwd: testRepoPath })

      // Now create test scenarios
      // staged.ts - new file, added to staging
      await fs.writeFile(join(testRepoPath, 'staged.ts'), 'staged')
      await execAsync('git add staged.ts', { cwd: testRepoPath })

      // tracked.ts - modify without staging (unstaged change)
      await fs.writeFile(join(testRepoPath, 'tracked.ts'), 'modified')

      // untracked.ts - new file, not added
      await fs.writeFile(join(testRepoPath, 'untracked.ts'), 'untracked')

      // Act
      const changes = await runner.getUncommittedChanges()

      // Assert
      expect(changes.staged).toContain('staged.ts')
      expect(changes.unstaged).toContain('tracked.ts')
      expect(changes.untracked).toContain('untracked.ts')
    })

    it('should return empty arrays when clean', async () => {
      // Act
      const changes = await runner.getUncommittedChanges()

      // Assert
      expect(changes.staged).toHaveLength(0)
      expect(changes.unstaged).toHaveLength(0)
      expect(changes.untracked).toHaveLength(0)
    })

    it('should detect untracked files', async () => {
      // Arrange
      await fs.writeFile(join(testRepoPath, 'new-file.ts'), 'content')

      // Act
      const changes = await runner.getUncommittedChanges()

      // Assert
      expect(changes.untracked).toContain('new-file.ts')
    })
  })

  describe('Stage 5: Branch Operations', () => {
    it('should create a new branch', async () => {
      // Act
      await runner.createBranch('new-feature')

      // Assert
      const { stdout } = await execAsync('git branch', { cwd: testRepoPath })
      expect(stdout).toContain('new-feature')
    })

    it('should checkout a branch', async () => {
      // Arrange
      await execAsync('git branch feature', { cwd: testRepoPath })

      // Act
      await runner.checkout('feature')

      // Assert
      const branch = await runner.getCurrentBranch()
      expect(branch).toBe('feature')
    })

    it('should create and checkout branch', async () => {
      // Act
      await runner.checkout('-b', 'another-feature')

      // Assert
      const branch = await runner.getCurrentBranch()
      expect(branch).toBe('another-feature')
    })

    it('should list branches', async () => {
      // Arrange
      await execAsync('git branch feature-1', { cwd: testRepoPath })
      await execAsync('git branch feature-2', { cwd: testRepoPath })

      // Act
      const branches = await runner.listBranches()

      // Assert
      expect(branches).toContain('main')
      expect(branches).toContain('feature-1')
      expect(branches).toContain('feature-2')
    })
  })

  describe('Stage 6: Error Handling', () => {
    it('should throw on invalid git directory', async () => {
      // Arrange
      const invalidRunner = new GitCommandRunner('/tmp/non-existent-path')

      // Act & Assert
      await expect(invalidRunner.getCurrentBranch()).rejects.toThrow()
    })

    it('should throw on commit with nothing staged', async () => {
      // Act & Assert
      await expect(runner.commit('Empty commit')).rejects.toThrow()
    })

    it('should throw on push without remote', async () => {
      // Act & Assert
      await expect(runner.push('origin', 'main')).rejects.toThrow()
    })

    it('should throw on fetch without remote', async () => {
      // Act & Assert
      await expect(runner.fetch('origin')).rejects.toThrow()
    })
  })

  describe('Integration: Complete Workflow', () => {
    it('should handle full commit and push workflow', async () => {
      // Create a bare "remote" repo
      const remotePath = `/tmp/test-remote-integration-${Date.now()}`
      await fs.mkdir(remotePath, { recursive: true })
      await execAsync('git init --bare', { cwd: remotePath })

      // Add remote
      await execAsync(`git remote add origin ${remotePath}`, { cwd: testRepoPath })

      try {
        // Full workflow: modify, add, commit, push
        await fs.mkdir(join(testRepoPath, 'src'), { recursive: true })
        await fs.writeFile(join(testRepoPath, 'src/feature.ts'), 'export const feature = {}')

        const changes = await runner.getUncommittedChanges()
        // Git may report 'src/' directory or 'src/feature.ts' depending on version
        expect(changes.untracked.length).toBeGreaterThan(0)
        expect(changes.untracked[0]).toMatch(/src/)

        await runner.add(['src/feature.ts'])

        const stagedChanges = await runner.getUncommittedChanges()
        expect(stagedChanges.staged).toContain('src/feature.ts')

        const sha = await runner.commit('Add feature module', {
          author: 'AI Developer <ai@dev.com>',
        })
        expect(sha).toBeDefined()

        await runner.push('origin', 'main')

        // Verify on remote
        const { stdout } = await execAsync('git log -1 --pretty=format:%s main', { cwd: remotePath })
        expect(stdout).toBe('Add feature module')
      } finally {
        await fs.rm(remotePath, { recursive: true, force: true })
      }
    })

    it('should handle feature branch workflow', async () => {
      // Create branch
      await runner.checkout('-b', 'feature/login')

      // Make changes
      await fs.writeFile(join(testRepoPath, 'auth.ts'), 'export function login() {}')
      await runner.add(['auth.ts'])
      await runner.commit('Add login function')

      // Verify branch has the commit
      const { stdout } = await execAsync('git log --oneline', { cwd: testRepoPath })
      expect(stdout).toContain('Add login function')

      // Switch back to main
      await runner.checkout('main')

      // Verify main does NOT have the commit
      const mainLog = await execAsync('git log --oneline', { cwd: testRepoPath })
      expect(mainLog.stdout).not.toContain('Add login function')
    })
  })
})
