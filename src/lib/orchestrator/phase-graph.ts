import type { WorkflowPhase } from './types'

interface PhaseEdge {
  to: WorkflowPhase
  condition?: string
}

interface ParallelGroup {
  branches: WorkflowPhase[]
  convergence: WorkflowPhase
}

export class PhaseGraph {
  private edges = new Map<WorkflowPhase, PhaseEdge[]>()
  private conditionalEdges = new Map<string, WorkflowPhase>()
  private parallelGroups = new Map<WorkflowPhase, ParallelGroup>()
  private phases = new Set<WorkflowPhase>()
  private startPhase: WorkflowPhase | null = null

  addPhase(phase: WorkflowPhase): void {
    this.phases.add(phase)
    if (!this.edges.has(phase)) this.edges.set(phase, [])
  }

  addSequence(phases: WorkflowPhase[]): void {
    for (let i = 0; i < phases.length; i++) {
      this.addPhase(phases[i])
      if (i === 0 && !this.startPhase) this.startPhase = phases[i]
      if (i < phases.length - 1) {
        this.edges.get(phases[i])!.push({ to: phases[i + 1] })
      }
    }
  }

  addConditionalEdge(from: WorkflowPhase, to: WorkflowPhase, condition: string): void {
    this.addPhase(from)
    this.addPhase(to)
    this.conditionalEdges.set(`${from}:${condition}`, to)
  }

  addParallelBranches(from: WorkflowPhase, branches: WorkflowPhase[], convergence: WorkflowPhase): void {
    this.addPhase(from)
    this.addPhase(convergence)
    const edgeList = this.edges.get(from) || []
    for (const branch of branches) {
      this.addPhase(branch)
      edgeList.push({ to: branch })
      const branchEdges = this.edges.get(branch) || []
      branchEdges.push({ to: convergence })
      this.edges.set(branch, branchEdges)
    }
    this.edges.set(from, edgeList)
    this.parallelGroups.set(from, { branches, convergence })
  }

  getNext(phase: WorkflowPhase): WorkflowPhase[] {
    if (!this.phases.has(phase)) throw new Error(`Phase "${phase}" not in graph`)
    return (this.edges.get(phase) || []).map(e => e.to)
  }

  getConditionalNext(phase: WorkflowPhase, condition: string): WorkflowPhase | undefined {
    return this.conditionalEdges.get(`${phase}:${condition}`)
  }

  getConvergencePoint(phase: WorkflowPhase): WorkflowPhase | undefined {
    return this.parallelGroups.get(phase)?.convergence
  }

  hasCycle(): boolean {
    const visited = new Set<WorkflowPhase>()
    const stack = new Set<WorkflowPhase>()
    const dfs = (phase: WorkflowPhase): boolean => {
      visited.add(phase)
      stack.add(phase)
      for (const edge of this.edges.get(phase) || []) {
        if (stack.has(edge.to)) return true
        if (!visited.has(edge.to) && dfs(edge.to)) return true
      }
      for (const [key, target] of this.conditionalEdges) {
        if (key.startsWith(`${phase}:`)) {
          if (stack.has(target)) return true
          if (!visited.has(target) && dfs(target)) return true
        }
      }
      stack.delete(phase)
      return false
    }
    for (const phase of this.phases) {
      if (!visited.has(phase) && dfs(phase)) return true
    }
    return false
  }

  getPhases(): WorkflowPhase[] {
    return [...this.phases]
  }

  getStartPhase(): WorkflowPhase {
    if (!this.startPhase) throw new Error('No start phase defined. Call addSequence first.')
    return this.startPhase
  }
}
