import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { WorktreeManager } from '../../src/lib/teams/worktree-manager'
import * as childProcess from 'child_process'

// Mock child_process
vi.mock('child_process', () => ({
  execSync: vi.fn(),
}))

// Mock fs
vi.mock('fs', () => ({
  existsSync: vi.fn().mockReturnValue(false),
  mkdirSync: vi.fn(),
  rmSync: vi.fn(),
  readFileSync: vi.fn().mockReturnValue('file content'),
}))

describe('WorktreeManager', () => {
  let manager: WorktreeManager
  const testBasePath = '/tmp/test-worktrees'

  beforeEach(() => {
    vi.clearAllMocks()
    manager = new WorktreeManager(testBasePath)
  })

  describe('初始化', () => {
    it('应该使用默认路径', () => {
      const defaultManager = new WorktreeManager()
      expect(defaultManager.getBasePath()).toBe('.claude/worktrees/teams')
    })

    it('应该使用自定义路径', () => {
      expect(manager.getBasePath()).toBe(testBasePath)
    })
  })

  describe('Worktree 管理', () => {
    beforeEach(() => {
      vi.mocked(childProcess.execSync).mockReturnValue('')
    })

    it('应该创建 worktree', () => {
      const path = manager.createWorktree('dev-001')

      expect(path).toContain('dev-001')
      expect(path).toContain(testBasePath)
      expect(childProcess.execSync).toHaveBeenCalledWith(
        expect.stringContaining('git worktree add'),
        expect.any(Object)
      )
    })

    it('应该记录创建的 worktree', () => {
      manager.createWorktree('dev-001')
      const path = manager.getWorktree('dev-001')

      expect(path).toBeDefined()
      expect(path).toContain('dev-001')
    })

    it('应该移除 worktree', () => {
      manager.createWorktree('dev-001')
      manager.removeWorktree('dev-001')

      expect(manager.getWorktree('dev-001')).toBeUndefined()
      expect(childProcess.execSync).toHaveBeenCalledWith(
        expect.stringContaining('git worktree remove'),
        expect.any(Object)
      )
    })

    it('应该获取所有 worktree', () => {
      manager.createWorktree('dev-001')
      manager.createWorktree('dev-002')

      const all = manager.getAllWorktrees()

      expect(all).toHaveLength(2)
      expect(all.map(w => w.agentId)).toContain('dev-001')
      expect(all.map(w => w.agentId)).toContain('dev-002')
    })
  })

  describe('代码合并', () => {
    it('应该合并 worktree 到主分支', () => {
      vi.mocked(childProcess.execSync)
        .mockReturnValueOnce('') // createWorktree
        .mockReturnValueOnce('') // git checkout
        .mockReturnValueOnce('') // git commit
        .mockReturnValueOnce('abc123') // git rev-parse
        .mockReturnValueOnce('') // git merge

      manager.createWorktree('dev-001')
      manager.mergeWorktree('dev-001', 'task-001')

      expect(childProcess.execSync).toHaveBeenCalledWith(
        expect.stringContaining('git checkout -b feature/task-001'),
        expect.any(Object)
      )
      expect(childProcess.execSync).toHaveBeenCalledWith(
        expect.stringContaining('git merge'),
        expect.any(Object)
      )
    })
  })

  describe('获取修改文件', () => {
    it('应该获取 worktree 中修改的文件列表', () => {
      const execMock = vi.mocked(childProcess.execSync)
      execMock
        .mockReturnValueOnce('') // createWorktree
        .mockReturnValueOnce('src/file1.ts\nsrc/file2.ts') // getChangedFiles

      manager.createWorktree('dev-001')
      const files = manager.getChangedFiles('dev-001')

      expect(files).toHaveLength(2)
      expect(files[0].path).toBe('src/file1.ts')
      expect(files[1].path).toBe('src/file2.ts')
    })
  })
})
