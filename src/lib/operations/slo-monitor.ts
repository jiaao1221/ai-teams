interface SLODefinition { target: number; metric: string; threshold: number; window: string }

export class SLOMonitor {
  private slos = new Map<string, SLODefinition>()
  private measurements = new Map<string, number[]>()
  defineSLO(name: string, def: SLODefinition): void { this.slos.set(name, def); this.measurements.set(name, []) }
  getSLO(name: string) { return this.slos.get(name) }
  recordMeasurement(name: string, value: number): void { const l = this.measurements.get(name) || []; l.push(value); this.measurements.set(name, l) }
  getCompliance(name: string): number {
    const slo = this.slos.get(name); const ms = this.measurements.get(name)
    if (!slo || !ms || ms.length === 0) return 100
    const higherIsBetter = slo.metric.toLowerCase().includes('uptime') || slo.metric.toLowerCase().includes('availability')
    return (ms.filter(v => higherIsBetter ? v >= slo.threshold : v <= slo.threshold).length / ms.length) * 100
  }
  getErrorBudget(name: string) {
    const slo = this.slos.get(name); if (!slo) return { total: 0, used: 0, remaining: 0 }
    const total = 100 - slo.target; const used = Math.max(0, 100 - this.getCompliance(name))
    return { total, used, remaining: Math.max(0, total - used) }
  }
  isBreached(name: string): boolean { const slo = this.slos.get(name); return slo ? this.getCompliance(name) < slo.target : false }
}
