import { DevAgent } from './dev-agent'
import { query } from '@anthropic-ai/claude-agent-sdk'
import type { DevTask, AgentConfig } from './types'

interface DevResult {
  success: boolean
  changedFiles: string[]
  testPassed: boolean
  buildPassed: boolean
  summary: string
  error?: string
  worktreePath?: string
}

export class ClaudeDevAgent extends DevAgent {
  private worktreePath: string

  constructor(config: AgentConfig, worktreePath: string) {
    super(config)
    this.worktreePath = worktreePath
  }

  getWorktreePath(): string {
    return this.worktreePath
  }

  /**
   * 生成给 Claude Agent SDK 的提示词
   */
  generatePrompt(task: DevTask): string {
    return `你是一个专业的软件工程师，使用 TDD（测试驱动开发）完成任务。\n\n## 任务信息\n- **ID**: ${task.id}\n- **标题**: ${task.title}\n- **描述**: ${task.description}\n- **目标文件**: ${task.targetFiles.join(', ')}\n- **复杂度**: ${task.estimatedComplexity}\n\n## 重要约束\n1. **工作目录**: ${this.worktreePath}\n2. 你必须在此目录下工作，不要切换目录\n3. 严格遵循 TDD 流程：红 -> 绿 -> 重构\n4. 所有代码必须通过 ESLint 和 TypeScript 检查\n5. 测试覆盖率 > 80%\n\n## 开发流程\n\n### 第1步：编写失败的测试\n1. 分析需求，确定需要测试的功能点\n2. 在对应的测试文件中编写测试用例\n3. 运行测试，确认测试失败\n4. 提交当前状态："测试已编写，当前失败"\n\n### 第2步：编写最小实现（绿）\n1. 编写最简单的代码使测试通过\n2. 不要过度设计，只写必要的代码\n3. 运行测试，确认测试通过\n4. 提交当前状态："实现已完成，测试通过"\n\n### 第3步：重构\n1. 检查代码是否有坏味道\n2. 在保持测试通过的前提下重构\n3. 运行测试确认没有回归\n4. 提交当前状态："重构完成"\n\n## 技术约束\n- 严格遵循 TypeScript 严格模式\n- 所有函数必须有返回类型声明\n- 禁止使用 any 类型\n- 函数圈复杂度不能超过 5\n- 命名要有意义，使用 camelCase\n\n## 验证清单（完成后勾选）\n- [ ] 编写了失败的测试\n- [ ] 编写了最小实现\n- [ ] 所有测试通过 (npm test)\n- [ ] 类型检查通过 (npm run build)\n- [ ] 代码符合项目风格\n\n## 输出格式\n完成后，请以以下格式输出结果：\n\n### 修改的文件\n- 文件路径1\n- 文件路径2\n\n### 测试运行结果\n✓ 通过 (x/x) 或 ✗ 失败\n\n### 构建结果\n✓ 成功 或 ✗ 失败\n\n### 实现说明\n简要描述实现思路和关键决策\n\n---\n开始工作！`
  }

  /**
   * 执行开发任务（使用 Claude Agent SDK）
   */
  async executeTask(task: DevTask): Promise<DevResult> {
    this.assignTask(task)

    try {
      const prompt = this.generatePrompt(task)

      // 调用 Claude Agent SDK
      let output = ''

      for await (const message of query({
        prompt,
        options: {
          allowedTools: ['Read', 'Edit', 'Write', 'Bash', 'Glob', 'Grep'],
          permissionMode: 'acceptEdits',
          settingSources: ['project'],
          maxBudgetUsd: 10.0,
          maxTurns: 50,
        },
      })) {
        if ('result' in message && typeof message.result === 'string') {
          output += message.result
        }
      }

      return {
        ...this.parseSDKOutput(output),
        worktreePath: this.worktreePath,
      }
    } catch (err) {
      return {
        success: false,
        changedFiles: [],
        testPassed: false,
        buildPassed: false,
        summary: '',
        error: String(err),
        worktreePath: this.worktreePath,
      }
    } finally {
      this.releaseTask()
    }
  }

  /**
   * 解析 Claude Agent SDK 的输出
   */
  parseSDKOutput(output: string): DevResult {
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
    const testMatch = output.match(/### 测试运行结果\n([\s\S]*?)(?=###|$)/)
    if (testMatch) {
      result.testPassed = testMatch[1].includes('✓') || testMatch[1].includes('通过')
    }

    // 解析构建结果
    const buildMatch = output.match(/### 构建结果\n([\s\S]*?)(?=###|$)/)
    if (buildMatch) {
      result.buildPassed = buildMatch[1].includes('✓') || buildMatch[1].includes('成功')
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
}
