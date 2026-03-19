import { describe, it, expect } from 'vitest'
import { AgentTemplateRegistry, BUILT_IN_ROLES } from '@/lib/agents/templates'

describe('AgentTemplateRegistry', () => {
  it('has all 11 built-in roles', () => { expect(Object.keys(BUILT_IN_ROLES)).toHaveLength(11) })
  it('each role has required fields', () => {
    for (const [name, role] of Object.entries(BUILT_IN_ROLES)) {
      expect(role.name).toBe(name); expect(role.displayName).toBeTruthy(); expect(role.phase).toBeTruthy()
      expect(role.systemPrompt).toBeTruthy(); expect(Array.isArray(role.tools)).toBe(true)
      expect(role.llmConfig.provider).toBeTruthy(); expect(role.llmConfig.model).toBeTruthy()
    }
  })
  it('registry returns role by name', () => {
    const registry = new AgentTemplateRegistry()
    const pm = registry.get('product_manager')
    expect(pm!.displayName).toBe('Product Manager')
  })
  it('registry lists roles by phase', () => {
    const registry = new AgentTemplateRegistry()
    const roles = registry.getByPhase('discovery')
    expect(roles.map(r => r.name)).toContain('product_manager')
    expect(roles.map(r => r.name)).toContain('ux_designer')
  })
  it('SE role is assigned to detailed_design phase', () => {
    const registry = new AgentTemplateRegistry()
    expect(registry.get('se')!.phase).toBe('detailed_design')
  })
})
