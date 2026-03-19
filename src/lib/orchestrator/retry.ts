const MAX_SAME_ISSUE_RETRIES = 3
const MAX_GATE_TOTAL_RETRIES = 5

interface FailureRecord {
  issueId: string
  count: number
}

export class RetryTracker {
  private issueRetries = new Map<string, Map<string, number>>()
  private totalRetries = new Map<string, number>()

  recordFailure(gateId: string, issueId: string): void {
    if (!this.issueRetries.has(gateId)) {
      this.issueRetries.set(gateId, new Map())
    }
    const issues = this.issueRetries.get(gateId)!
    issues.set(issueId, (issues.get(issueId) || 0) + 1)
    this.totalRetries.set(gateId, (this.totalRetries.get(gateId) || 0) + 1)
  }

  canRetry(gateId: string, issueId: string): boolean {
    if (this.isDeadlocked(gateId)) return false
    const issues = this.issueRetries.get(gateId)
    if (!issues) return true
    return (issues.get(issueId) || 0) < MAX_SAME_ISSUE_RETRIES
  }

  isDeadlocked(gateId: string): boolean {
    return (this.totalRetries.get(gateId) || 0) >= MAX_GATE_TOTAL_RETRIES
  }

  getEscalationLevel(gateId: string, issueId: string): number {
    const issues = this.issueRetries.get(gateId)
    if (!issues) return 0
    return issues.get(issueId) || 0
  }

  getState(gateId: string): { issues: FailureRecord[]; total: number } {
    const issues = this.issueRetries.get(gateId)
    const records: FailureRecord[] = []
    if (issues) {
      for (const [issueId, count] of issues) {
        records.push({ issueId, count })
      }
    }
    return { issues: records, total: this.totalRetries.get(gateId) || 0 }
  }

  reset(gateId: string): void {
    this.issueRetries.delete(gateId)
    this.totalRetries.delete(gateId)
  }
}
