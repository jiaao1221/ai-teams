interface TokenRecord { inputTokens: number; outputTokens: number }

export class MetricsCollector {
  private tokenUsage = new Map<string, TokenRecord>()
  private phaseTimers = new Map<string, { start: number; end?: number }>()
  private gateResults = new Map<string, { passes: number; failures: number }>()

  recordTokenUsage(agentId: string, _provider: string, input: number, output: number): void {
    const c = this.tokenUsage.get(agentId) || { inputTokens: 0, outputTokens: 0 }
    c.inputTokens += input; c.outputTokens += output; this.tokenUsage.set(agentId, c)
  }
  getTokenUsage(agentId: string): TokenRecord { return this.tokenUsage.get(agentId) || { inputTokens: 0, outputTokens: 0 } }
  startPhase(phase: string): void { this.phaseTimers.set(phase, { start: Date.now() }) }
  endPhase(phase: string): void { const t = this.phaseTimers.get(phase); if (t) t.end = Date.now() }
  getPhaseDuration(phase: string): number { const t = this.phaseTimers.get(phase); return t?.end ? t.end - t.start : 0 }
  recordGateResult(gateId: string, passed: boolean): void {
    const s = this.gateResults.get(gateId) || { passes: 0, failures: 0 }
    passed ? s.passes++ : s.failures++; this.gateResults.set(gateId, s)
  }
  getGateStats(gateId: string) { return this.gateResults.get(gateId) || { passes: 0, failures: 0 } }
  getReworkRatio(): number {
    let total = 0, failures = 0
    for (const s of this.gateResults.values()) { total += s.passes + s.failures; failures += s.failures }
    return total === 0 ? 0 : failures / total
  }
  getSummary() {
    let totalTokens = 0
    for (const t of this.tokenUsage.values()) totalTokens += t.inputTokens + t.outputTokens
    let totalGateChecks = 0
    for (const s of this.gateResults.values()) totalGateChecks += s.passes + s.failures
    return { totalTokens, totalGateChecks, reworkRatio: this.getReworkRatio() }
  }
}
