import { describe, it, expect, beforeEach } from 'vitest'
import { ClaudeDevAgent } from '@/lib/teams/claude-dev-agent'
import { resolve } from 'path'

describe('ClaudeDevAgent Worktree Restriction', () => {
  const mockWorktree = resolve('/tmp/test-worktree/agent-001')
  const mockConfig = {
    id: 'dev-001',
    type: 'developer' as const,
    capabilities: ['typescript'],
    maxConcurrentTasks: 1,
  }

  let agent: ClaudeDevAgent

  beforeEach(() => {
    agent = new ClaudeDevAgent(mockConfig, mockWorktree)
  })

  describe('validatePath', () => {
    it('should allow paths within worktree', () => {
      // @ts-expect-error - accessing private method for testing
      const result = agent.validatePath('src/components/button.tsx')
      expect(result.valid).toBe(true)
      expect(result.resolvedPath).toBe(resolve(mockWorktree, 'src/components/button.tsx'))
    })

    it('should allow absolute paths within worktree', () => {
      // @ts-expect-error - accessing private method for testing
      const result = agent.validatePath(resolve(mockWorktree, 'src/app.ts'))
      expect(result.valid).toBe(true)
    })

    it('should reject paths outside worktree (..)', () => {
      // @ts-expect-error - accessing private method for testing
      const result = agent.validatePath('../other-project/file.ts')
      expect(result.valid).toBe(false)
      expect(result.error).toContain('路径越界')
    })

    it('should reject absolute paths outside worktree', () => {
      // @ts-expect-error - accessing private method for testing
      const result = agent.validatePath('/etc/passwd')
      expect(result.valid).toBe(false)
      expect(result.error).toContain('路径越界')
    })

    it('should reject paths with multiple ..', () => {
      // @ts-expect-error - accessing private method for testing
      const result = agent.validatePath('../../../etc/passwd')
      expect(result.valid).toBe(false)
    })

    it('should reject empty paths', () => {
      // @ts-expect-error - accessing private method for testing
      const result = agent.validatePath('')
      expect(result.valid).toBe(false)
      expect(result.error).toBe('路径不能为空')
    })
  })

  describe('createPathValidationHook', () => {
    // @ts-expect-error - accessing private method for testing
    let hook: ReturnType<typeof agent.createPathValidationHook>

    beforeEach(() => {
      // @ts-expect-error - accessing private method for testing
      hook = agent.createPathValidationHook()
    })

    describe('Read tool', () => {
      it('should allow Read within worktree', async () => {
        const result = await hook.hooks[0]({
          hook_event_name: 'PreToolUse',
          tool_name: 'Read',
          tool_input: { path: 'src/app.ts' },
          tool_use_id: 'test-001',
          session_id: 'session-001',
          transcript_path: '/tmp/transcript.jsonl',
          cwd: mockWorktree,
        })

        expect(result.hookSpecificOutput.permissionDecision).toBe('allow')
        expect(result.hookSpecificOutput.updatedInput?.path).toBe(resolve(mockWorktree, 'src/app.ts'))
      })

      it('should deny Read outside worktree', async () => {
        const result = await hook.hooks[0]({
          hook_event_name: 'PreToolUse',
          tool_name: 'Read',
          tool_input: { path: '/etc/passwd' },
          tool_use_id: 'test-001',
          session_id: 'session-001',
          transcript_path: '/tmp/transcript.jsonl',
          cwd: mockWorktree,
        })

        expect(result.hookSpecificOutput.permissionDecision).toBe('deny')
        expect(result.hookSpecificOutput.permissionDecisionReason).toContain('路径越界')
      })
    })

    describe('Write tool', () => {
      it('should allow Write within worktree', async () => {
        const result = await hook.hooks[0]({
          hook_event_name: 'PreToolUse',
          tool_name: 'Write',
          tool_input: { path: 'src/new-file.ts', content: 'test' },
          tool_use_id: 'test-002',
          session_id: 'session-001',
          transcript_path: '/tmp/transcript.jsonl',
          cwd: mockWorktree,
        })

        expect(result.hookSpecificOutput.permissionDecision).toBe('allow')
        expect(result.hookSpecificOutput.updatedInput?.path).toBe(resolve(mockWorktree, 'src/new-file.ts'))
      })

      it('should deny Write outside worktree', async () => {
        const result = await hook.hooks[0]({
          hook_event_name: 'PreToolUse',
          tool_name: 'Write',
          tool_input: { path: '../outside-worktree.ts', content: 'test' },
          tool_use_id: 'test-002',
          session_id: 'session-001',
          transcript_path: '/tmp/transcript.jsonl',
          cwd: mockWorktree,
        })

        expect(result.hookSpecificOutput.permissionDecision).toBe('deny')
      })
    })

    describe('Edit tool', () => {
      it('should allow Edit within worktree', async () => {
        const result = await hook.hooks[0]({
          hook_event_name: 'PreToolUse',
          tool_name: 'Edit',
          tool_input: { path: 'src/app.ts', oldString: 'foo', newString: 'bar' },
          tool_use_id: 'test-003',
          session_id: 'session-001',
          transcript_path: '/tmp/transcript.jsonl',
          cwd: mockWorktree,
        })

        expect(result.hookSpecificOutput.permissionDecision).toBe('allow')
      })

      it('should deny Edit outside worktree', async () => {
        const result = await hook.hooks[0]({
          hook_event_name: 'PreToolUse',
          tool_name: 'Edit',
          tool_input: { path: '../../../etc/passwd', oldString: 'foo', newString: 'bar' },
          tool_use_id: 'test-003',
          session_id: 'session-001',
          transcript_path: '/tmp/transcript.jsonl',
          cwd: mockWorktree,
        })

        expect(result.hookSpecificOutput.permissionDecision).toBe('deny')
      })
    })

    describe('Bash tool', () => {
      it('should allow safe Bash commands', async () => {
        const result = await hook.hooks[0]({
          hook_event_name: 'PreToolUse',
          tool_name: 'Bash',
          tool_input: { command: 'npm test' },
          tool_use_id: 'test-004',
          session_id: 'session-001',
          transcript_path: '/tmp/transcript.jsonl',
          cwd: mockWorktree,
        })

        expect(result.hookSpecificOutput.permissionDecision).toBe('allow')
        expect(result.hookSpecificOutput.updatedInput?.command).toContain(`cd "${mockWorktree}"`)
      })

      it('should deny cd to root directory', async () => {
        const result = await hook.hooks[0]({
          hook_event_name: 'PreToolUse',
          tool_name: 'Bash',
          tool_input: { command: 'cd / && ls' },
          tool_use_id: 'test-004',
          session_id: 'session-001',
          transcript_path: '/tmp/transcript.jsonl',
          cwd: mockWorktree,
        })

        expect(result.hookSpecificOutput.permissionDecision).toBe('deny')
        expect(result.hookSpecificOutput.permissionDecisionReason).toContain('危险操作')
      })

      it('should deny cd to parent directory', async () => {
        const result = await hook.hooks[0]({
          hook_event_name: 'PreToolUse',
          tool_name: 'Bash',
          tool_input: { command: 'cd .. && cat secret.txt' },
          tool_use_id: 'test-004',
          session_id: 'session-001',
          transcript_path: '/tmp/transcript.jsonl',
          cwd: mockWorktree,
        })

        expect(result.hookSpecificOutput.permissionDecision).toBe('deny')
      })

      it('should deny rm -rf /', async () => {
        const result = await hook.hooks[0]({
          hook_event_name: 'PreToolUse',
          tool_name: 'Bash',
          tool_input: { command: 'rm -rf /' },
          tool_use_id: 'test-004',
          session_id: 'session-001',
          transcript_path: '/tmp/transcript.jsonl',
          cwd: mockWorktree,
        })

        expect(result.hookSpecificOutput.permissionDecision).toBe('deny')
      })

      it('should wrap commands with cd to worktree', async () => {
        const result = await hook.hooks[0]({
          hook_event_name: 'PreToolUse',
          tool_name: 'Bash',
          tool_input: { command: 'ls -la' },
          tool_use_id: 'test-004',
          session_id: 'session-001',
          transcript_path: '/tmp/transcript.jsonl',
          cwd: mockWorktree,
        })

        expect(result.hookSpecificOutput.permissionDecision).toBe('allow')
        expect(result.hookSpecificOutput.updatedInput?.command).toBe(`cd "${mockWorktree}" && ls -la`)
      })
    })

    describe('Glob tool', () => {
      it('should allow Glob within worktree', async () => {
        const result = await hook.hooks[0]({
          hook_event_name: 'PreToolUse',
          tool_name: 'Glob',
          tool_input: { pattern: '**/*.ts' },
          tool_use_id: 'test-005',
          session_id: 'session-001',
          transcript_path: '/tmp/transcript.jsonl',
          cwd: mockWorktree,
        })

        expect(result.hookSpecificOutput.permissionDecision).toBe('allow')
        expect(result.hookSpecificOutput.updatedInput?.path).toBe(mockWorktree)
      })

      it('should deny Glob outside worktree', async () => {
        const result = await hook.hooks[0]({
          hook_event_name: 'PreToolUse',
          tool_name: 'Glob',
          tool_input: { pattern: '*.ts', path: '/etc' },
          tool_use_id: 'test-005',
          session_id: 'session-001',
          transcript_path: '/tmp/transcript.jsonl',
          cwd: mockWorktree,
        })

        expect(result.hookSpecificOutput.permissionDecision).toBe('deny')
      })
    })

    describe('Grep tool', () => {
      it('should allow Grep within worktree', async () => {
        const result = await hook.hooks[0]({
          hook_event_name: 'PreToolUse',
          tool_name: 'Grep',
          tool_input: { pattern: 'function', path: 'src' },
          tool_use_id: 'test-006',
          session_id: 'session-001',
          transcript_path: '/tmp/transcript.jsonl',
          cwd: mockWorktree,
        })

        expect(result.hookSpecificOutput.permissionDecision).toBe('allow')
      })

      it('should deny Grep outside worktree', async () => {
        const result = await hook.hooks[0]({
          hook_event_name: 'PreToolUse',
          tool_name: 'Grep',
          tool_input: { pattern: 'password', path: '/etc' },
          tool_use_id: 'test-006',
          session_id: 'session-001',
          transcript_path: '/tmp/transcript.jsonl',
          cwd: mockWorktree,
        })

        expect(result.hookSpecificOutput.permissionDecision).toBe('deny')
      })
    })

    describe('non-file tools', () => {
      it('should allow other tools without restriction', async () => {
        const result = await hook.hooks[0]({
          hook_event_name: 'PreToolUse',
          tool_name: 'SomeOtherTool',
          tool_input: { data: 'test' },
          tool_use_id: 'test-007',
          session_id: 'session-001',
          transcript_path: '/tmp/transcript.jsonl',
          cwd: mockWorktree,
        })

        expect(result.hookSpecificOutput.permissionDecision).toBe('allow')
      })
    })
  })
})
