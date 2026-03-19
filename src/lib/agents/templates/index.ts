import { type AgentRoleTemplate, BUILT_IN_ROLES } from './roles'
export { BUILT_IN_ROLES }
export type { AgentRoleTemplate }
export class AgentTemplateRegistry {
  private templates: Record<string, AgentRoleTemplate>
  constructor() { this.templates = { ...BUILT_IN_ROLES } }
  get(name: string): AgentRoleTemplate | undefined { return this.templates[name] }
  getAll(): AgentRoleTemplate[] { return Object.values(this.templates) }
  getByPhase(phase: string): AgentRoleTemplate[] { return this.getAll().filter(t => t.phase === phase) }
  register(template: AgentRoleTemplate): void { this.templates[template.name] = template }
}
