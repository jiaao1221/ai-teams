import { describe, it, expect, vi, beforeEach } from 'vitest'
import { DevAgent } from '../../src/lib/teams/dev-agent'
import type { DevTask } from '../../src/lib/teams/types'

describe('DevAgent', () => {
  let agent: DevAgent

  beforeEach(() => {
    agent = new DevAgent({
      id: 'dev-001',
      type: 'developer',
      capabilities: ['typescript'],
      maxConcurrentTasks: 1,
    })
  })

  describe('配置与状态', () => {
    it('应该正确存储配置', () => {
      expect(agent.getId()).toBe('dev-001')
      expect(agent.getCapabilities()).toContain('typescript')
      expect(agent.isAvailable()).toBe(true)
    })

    it('接收任务后应该变为不可用', () => {
      const task: DevTask = {
        id: 'task-1',
        title: '测试任务',
        description: '测试描述',
        targetFiles: ['src/test.ts'],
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

      agent.assignTask(task)

      expect(agent.isAvailable()).toBe(false)
      expect(agent.getCurrentTask()?.id).toBe('task-1')
    })

    it('释放任务后应该恢复可用', () => {
      const task: DevTask = {
        id: 'task-1',
        title: '测试任务',
        description: '测试描述',
        targetFiles: ['src/test.ts'],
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

      agent.assignTask(task)
      agent.releaseTask()

      expect(agent.isAvailable()).toBe(true)
      expect(agent.getCurrentTask()).toBeNull()
    })
  })

  describe('任务执行', () => {
    it('应该生成正确的开发提示词', () => {
      const task: DevTask = {
        id: 'task-1',
        title: '实现用户认证',
        description: '添加登录和注册功能',
        targetFiles: ['src/auth.ts', 'src/user.ts'],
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

      expect(prompt).toContain('**标题**: 实现用户认证')
      expect(prompt).toContain('TDD')
      expect(prompt).toContain('src/auth.ts')
      expect(prompt).toContain('红')
      expect(prompt).toContain('绿')
    })

    it('应该检查能力匹配', () => {
      const matchingTask: DevTask = {
        id: 'task-1',
        title: 'TS任务',
        description: '描述',
        targetFiles: ['a.ts'],
        dependencies: [],
        requiredCapabilities: ['typescript'],
        priority: 5,
        estimatedComplexity: 'M',
        maxRetries: 2,
        status: 'pending',
        currentAttempt: 0,
        attempts: [],
        createdAt: new Date(),
      }

      const nonMatchingTask: DevTask = {
        id: 'task-2',
        title: 'Python任务',
        description: '描述',
        targetFiles: ['a.py'],
        dependencies: [],
        requiredCapabilities: ['python'],
        priority: 5,
        estimatedComplexity: 'M',
        maxRetries: 2,
        status: 'pending',
        currentAttempt: 0,
        attempts: [],
        createdAt: new Date(),
      }

      expect(agent.canHandle(matchingTask)).toBe(true)
      expect(agent.canHandle(nonMatchingTask)).toBe(false)
    })
  })

  describe('结果解析', () => {
    it('应该正确解析Agent输出', () => {
      const output = `
## 开发完成

### 修改的文件
- src/auth.ts
- tests/auth.test.ts

### 测试运行结果
✓ 所有测试通过 (5/5)

### 构建结果
✓ 类型检查通过

### 实现说明
实现了用户认证功能
`

      const result = agent.parseResult(output)

      expect(result.success).toBe(true)
      expect(result.changedFiles).toContain('src/auth.ts')
      expect(result.changedFiles).toContain('tests/auth.test.ts')
      expect(result.testPassed).toBe(true)
      expect(result.buildPassed).toBe(true)
    })

    it('应该识别失败的测试', () => {
      const output = `
### 测试运行结果
✗ 测试失败 (3/5)

Error: expect(received).toBe(expected)
`

      const result = agent.parseResult(output)

      expect(result.success).toBe(false)
      expect(result.testPassed).toBe(false)
    })
  })
})
