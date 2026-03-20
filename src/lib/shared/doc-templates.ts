export const DESIGN_DOC_TEMPLATE = `# {项目名称} - 产品设计文档

## 1. 项目概述
{描述项目背景、目标和范围}

## 2. 用户故事 / 用例
作为...我希望...以便...

## 3. 功能需求
{列出核心功能需求}

## 4. 非功能性需求
{性能、安全、可用性等要求}

## 5. 技术选型建议
{推荐的技术栈和工具}

## 6. 约束条件
{时间、预算、技术约束}

## 7. 优先级排序
P0: {最高优先级功能}
P1: {高优先级功能}
P2: {中优先级功能}

## 8. 成功标准
{可量化的成功指标}`

export interface SectionSpec {
  number: number
  name: string
  pattern: RegExp
}

export const DESIGN_DOC_SECTIONS: SectionSpec[] = [
  { number: 1, name: '1. 项目概述',       pattern: /##\s*1\.\s*项目概述/ },
  { number: 2, name: '2. 用户故事 / 用例', pattern: /##\s*2\.\s*用户故事/ },
  { number: 3, name: '3. 功能需求',       pattern: /##\s*3\.\s*功能需求/ },
  { number: 4, name: '4. 非功能性需求',   pattern: /##\s*4\.\s*非功能性需求/ },
  { number: 5, name: '5. 技术选型建议',   pattern: /##\s*5\.\s*技术选型建议/ },
  { number: 6, name: '6. 约束条件',       pattern: /##\s*6\.\s*约束条件/ },
  { number: 7, name: '7. 优先级排序',     pattern: /##\s*7\.\s*优先级排序/ },
  { number: 8, name: '8. 成功标准',       pattern: /##\s*8\.\s*成功标准/ },
]
