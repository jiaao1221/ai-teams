interface BranchRecord {
  taskId: string
  branchName: string
  agentId: string
  status: 'active' | 'merged' | 'abandoned'
}

export class BranchManager {
  private branches = new Map<string, BranchRecord>()

  getBranchName(taskId: string): string {
    return `feature/${taskId}`
  }

  create(taskId: string, agentId: string): BranchRecord {
    const record: BranchRecord = {
      taskId,
      branchName: this.getBranchName(taskId),
      agentId,
      status: 'active',
    }
    this.branches.set(taskId, record)
    return record
  }

  markMerged(taskId: string): void {
    const b = this.branches.get(taskId)
    if (b) b.status = 'merged'
  }

  markAbandoned(taskId: string): void {
    const b = this.branches.get(taskId)
    if (b) b.status = 'abandoned'
  }

  getStatus(taskId: string): string {
    return this.branches.get(taskId)?.status ?? 'unknown'
  }

  getActive(): BranchRecord[] {
    return [...this.branches.values()].filter(b => b.status === 'active')
  }

  getMerged(): BranchRecord[] {
    return [...this.branches.values()].filter(b => b.status === 'merged')
  }
}
