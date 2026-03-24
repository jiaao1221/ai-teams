import type { DevTask, AgentConfig, Attempt } from './types'

interface DevResult {
  success: boolean
  changedFiles: string[]
  testPassed: boolean
  buildPassed: boolean
  summary: string
  error?: string
}

export class DevAgent {
  private config: AgentConfig
  private currentTask: DevTask | null = null
  private status: 'idle' | 'busy' | 'offline' = 'idle'

  constructor(config: AgentConfig) {
    this.config = { ...config, status: 'idle' }
  }

  getId(): string {
    return this.config.id
  }

  getCapabilities(): string[] {
    return this.config.capabilities
  }

  isAvailable(): boolean {
    return this.status === 'idle' && this.currentTask === null
  }

  canHandle(task: DevTask): boolean {
    return task.requiredCapabilities.every(cap =>
      this.config.capabilities.includes(cap)
    )
  }

  assignTask(task: DevTask): void {
    this.currentTask = task
    this.status = 'busy'
  }

  getCurrentTask(): DevTask | null {
    return this.currentTask
  }

  releaseTask(): void {
    this.currentTask = null
    this.status = 'idle'
  }

  /**
   * 生成给 Claude Code Agent 的开发提示词
   */
  generatePrompt(task: DevTask): string {
    return `你是一个使用TDD（测试驱动开发）的软件工程师。

## 任务信息
- **任务ID**: ${task.id}
- **标题**: ${task.title}
- **描述**: ${task.description}
- **目标文件**: ${task.targetFiles.join(', ')}
- **复杂度**: ${task.estimatedComplexity}

## 开发流程（必须严格遵守）

### 第一步：编写失败的测试（红）
1. 分析需求，确定需要测试的功能点
2. 在对应的测试文件中编写测试用例
3. 运行测试，确认测试失败
4. 提交当前状态："测试已编写，当前失败"

### 第二步：编写最小实现（绿）
1. 编写最简单的代码使测试通过
2. 不要过度设计，只写必要的代码
3. 运行测试，确认测试通过
4. 提交当前状态："实现已完成，测试通过"

### 第三步：重构（重构）
1. 检查代码是否有坏味道
2. 在保持测试通过的前提下重构
3. 运行测试确认没有回归
4. 提交当前状态："重构完成"

## 技术约束
- 严格遵循TypeScript严格模式
- 所有函数必须有返回类型声明
- 禁止使用any类型
- 测试覆盖率必须达到80%以上
- 圈复杂度不能超过5

## 验证清单（完成后勾选）
- [ ] 编写了失败的测试
- [ ] 编写了最小实现
- [ ] 所有测试通过 (npm test)
- [ ] 类型检查通过 (npm run build)
- [ ] 代码符合项目风格

## 输出格式
完成后，请以以下格式输出结果：

### 修改的文件
- 文件路径1
- 文件路径2

### 测试运行结果
✓ 所有测试通过 (x/x) 或 ✗ 测试失败

### 构建结果
✓ 类型检查通过 或 ✗ 类型检查失败

### 实现说明
简要描述实现思路和关键决策

---
开始开发！
`
  }

  /**
   * 解析 Agent 的输出结果
   */
  parseResult(output: string): DevResult {
    const result: DevResult = {
      success: false,
      changedFiles: [],
      testPassed: false,
      buildPassed: false,
      summary: '',
    }

    // 解析修改的文件
    const filesMatch = output.match(/### 修改的文件\n([\s\S]*?)(?=###|$)/)
    if (filesMatch) {
      const fileLines = filesMatch[1].split('\n')
      for (const line of fileLines) {
        const fileMatch = line.match(/- (.+)/)
        if (fileMatch) {
          result.changedFiles.push(fileMatch[1].trim())
        }
      }
    }

    // 解析测试结果
    if (output.includes('✓') && output.includes('测试通过')) {
      result.testPassed = true
    } else if (output.includes('✗') || output.includes('测试失败')) {
      result.testPassed = false
    }

    // 解析构建结果
    if (output.includes('类型检查通过')) {
      result.buildPassed = true
    } else if (output.includes('类型检查失败')) {
      result.buildPassed = false
    }

    // 解析实现说明
    const summaryMatch = output.match(/### 实现说明\n([\s\S]*?)$/)
    if (summaryMatch) {
      result.summary = summaryMatch[1].trim()
    }

    // 判断整体成功
    result.success = result.testPassed && result.buildPassed && result.changedFiles.length > 0

    return result
  }

  /**
   * 生成尝试记录
   */
  createAttempt(outcome: Attempt['outcome'], errorMessage?: string): Attempt {
    return {
      agentId: this.config.id,
      startedAt: new Date(),
      completedAt: new Date(),
      outcome,
      errorMessage,
      changedFiles: this.currentTask?.targetFiles,
    }
  }
}
