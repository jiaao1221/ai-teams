import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ClaudeDevAgent } from '../../src/lib/teams/claude-dev-agent'
import type { DevTask, AgentConfig } from '../../src/lib/teams/types'

describe('ClaudeDevAgent', () => {
  let agent: ClaudeDevAgent
  const worktreePath = '/tmp/test-worktree/dev-001'

  beforeEach(() => {
    const config: AgentConfig = {
      id: 'dev-001',
      type: 'developer',
      capabilities: ['typescript', 'react'],
      maxConcurrentTasks: 1,
    }
    agent = new ClaudeDevAgent(config, worktreePath)
  })

  describe('初始化', () => {
    it('应该正确存储 worktree 路径', () => {
      expect(agent.getWorktreePath()).toBe(worktreePath)
    })

    it('应该继承 DevAgent 的能力', () => {
      expect(agent.getId()).toBe('dev-001')
      expect(agent.getCapabilities()).toContain('typescript')
      expect(agent.isAvailable()).toBe(true)
    })
  })

  describe('提示词生成', () => {
    it('应该生成包含 worktree 路径的提示词', () => {
      const task: DevTask = {
        id: 'task-001',
        title: '实现用户认证',
        description: '添加登录功能',
        targetFiles: ['src/auth.ts'],
        dependencies: [],
        requiredCapabilities: ['typescript'],
        priority: 5,
        estimatedComplexity: 'M',
        maxRetries: 2,
        status: 'running',
        currentAttempt: 1,
        attempts: [],
        createdAt: new Date(),
      }

      const prompt = agent.generatePrompt(task)

      expect(prompt).toContain('task-001')
      expect(prompt).toContain('实现用户认证')
      expect(prompt).toContain(worktreePath)
      expect(prompt).toContain('TDD')
      expect(prompt).toContain('红 -> 绿 -> 重构')
    })

    it('提示词应该包含所有目标文件', () => {
      const task: DevTask = {
        id: 'task-002',
        title: '重构组件',
        description: '优化代码',
        targetFiles: ['src/comp1.tsx', 'src/comp2.tsx', 'tests/comp.test.ts'],
        dependencies: [],
        requiredCapabilities: ['typescript'],
        priority: 5,
        estimatedComplexity: 'M',
        maxRetries: 2,
        status: 'running',
        currentAttempt: 1,
        attempts: [],
        createdAt: new Date(),
      }

      const prompt = agent.generatePrompt(task)

      expect(prompt).toContain('src/comp1.tsx')
      expect(prompt).toContain('src/comp2.tsx')
      expect(prompt).toContain('tests/comp.test.ts')
    })
  })

  describe('结果解析', () => {
    it('应该正确解析成功的输出', () => {
      const output = `
### 修改的文件
- src/auth.ts
- tests/auth.test.ts

### 测试运行结果
✓ 通过 (5/5)

### 构建结果
✓ 成功

### 实现说明
实现了用户认证功能
`

      const result = agent.parseSDKOutput(output)

      expect(result.success).toBe(true)
      expect(result.changedFiles).toContain('src/auth.ts')
      expect(result.changedFiles).toContain('tests/auth.test.ts')
      expect(result.testPassed).toBe(true)
      expect(result.buildPassed).toBe(true)
    })

    it('应该识别失败的测试', () => {
      const output = `
### 修改的文件
- src/auth.ts

### 测试运行结果
✗ 失败 (3/5)

Error: test failed
`

      const result = agent.parseSDKOutput(output)

      expect(result.success).toBe(false)
      expect(result.testPassed).toBe(false)
    })

    it('应该识别构建失败', () => {
      const output = `
### 修改的文件
- src/auth.ts

### 测试运行结果
✓ 通过 (5/5)

### 构建结果
✗ 失败

Type error in src/auth.ts
`

      const result = agent.parseSDKOutput(output)

      expect(result.success).toBe(false)
      expect(result.buildPassed).toBe(false)
    })
  })
})
