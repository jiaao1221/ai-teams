import { describe, it, expect, beforeEach } from 'vitest'
import { DiagramTool } from '@/lib/agents/tools/diagram'

describe('DiagramTool', () => {
  let tool: DiagramTool
  beforeEach(() => { tool = new DiagramTool() })

  it('has correct tool definition', () => {
    expect(tool.name).toBe('diagram')
    expect(tool.definition.parameters.properties).toHaveProperty('type')
    expect(tool.definition.parameters.properties).toHaveProperty('content')
  })

  it('generates mermaid diagram', async () => {
    const result = await tool.execute({ type: 'c4_context', content: 'User --> System: uses' }, '/tmp')
    const parsed = JSON.parse(result)
    expect(parsed.format).toBe('mermaid')
    expect(parsed.content).toContain('graph')
  })

  it('supports multiple diagram types', async () => {
    for (const type of ['c4_context', 'c4_container', 'flowchart', 'er_diagram', 'sequence', 'network_topology']) {
      const result = await tool.execute({ type, content: 'test' }, '/tmp')
      const parsed = JSON.parse(result)
      expect(parsed.type).toBe(type)
    }
  })
})
