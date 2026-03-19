export interface Finding { severity: 'critical' | 'high' | 'medium' | 'low'; rule: string; file: string; line: number }
export interface ScanResult { passed: boolean; findings: Finding[] }
export interface AuditInput { sast: ScanResult; sca: ScanResult; secretScan: ScanResult }
export interface AuditResult { passed: boolean; totalFindings: number; criticalCount: number; highCount: number; report: string }

export class SecurityAuditPipeline {
  evaluate(input: AuditInput): AuditResult {
    const all = [...input.sast.findings, ...input.sca.findings, ...input.secretScan.findings]
    const criticalCount = all.filter(f => f.severity === 'critical').length
    const highCount = all.filter(f => f.severity === 'high').length
    const passed = input.sast.passed && input.sca.passed && input.secretScan.passed
    const report = all.map(f => `[${f.severity.toUpperCase()}] ${f.rule} in ${f.file}:${f.line}`).join('\n')
    return { passed, totalFindings: all.length, criticalCount, highCount, report }
  }
}
