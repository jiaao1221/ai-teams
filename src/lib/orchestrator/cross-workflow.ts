export class CrossWorkflowTracker {
  private deps = new Map<string, string[]>()
  private completed = new Set<string>()
  addDependency(workflow: string, dependsOn: string): void { const l = this.deps.get(workflow) || []; if (!l.includes(dependsOn)) l.push(dependsOn); this.deps.set(workflow, l) }
  getDependencies(workflow: string): string[] { return this.deps.get(workflow) || [] }
  markCompleted(workflow: string): void { this.completed.add(workflow) }
  isBlocked(workflow: string): boolean { return (this.deps.get(workflow) || []).some(d => !this.completed.has(d)) }
  getAffectedByChange(workflow: string): string[] { const a: string[] = []; for (const [wf, deps] of this.deps) { if (deps.includes(workflow)) a.push(wf) }; return a }
}
