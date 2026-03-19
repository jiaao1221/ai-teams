export interface FileConflict { file: string; heldBy: string }

export class ConflictDetector {
  private intents = new Map<string, string[]>()
  private fileLocks = new Map<string, string[]>()

  declareIntent(agentId: string, files: string[]): void {
    this.intents.set(agentId, files)
    for (const file of files) {
      const holders = this.fileLocks.get(file) || []
      if (!holders.includes(agentId)) holders.push(agentId)
      this.fileLocks.set(file, holders)
    }
  }

  hasConflict(agentId: string): boolean { return this.getConflicts(agentId).length > 0 }

  getConflicts(agentId: string): FileConflict[] {
    const files = this.intents.get(agentId) || []
    const conflicts: FileConflict[] = []
    for (const file of files) {
      const holders = this.fileLocks.get(file) || []
      const prior = holders.find(h => h !== agentId)
      if (prior) conflicts.push({ file, heldBy: prior })
    }
    return conflicts
  }

  release(agentId: string): void {
    const files = this.intents.get(agentId) || []
    for (const file of files) {
      const holders = this.fileLocks.get(file) || []
      this.fileLocks.set(file, holders.filter(h => h !== agentId))
    }
    this.intents.delete(agentId)
  }

  getSerializedOrder(file: string): string[] { return this.fileLocks.get(file) || [] }
}
