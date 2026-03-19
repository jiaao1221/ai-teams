import { describe, it, expect } from 'vitest'
import { SecurityAuditPipeline } from '@/lib/orchestrator/security-audit'

describe('SecurityAuditPipeline', () => {
  it('passes when all scans clean', () => {
    const r = new SecurityAuditPipeline().evaluate({ sast: { passed: true, findings: [] }, sca: { passed: true, findings: [] }, secretScan: { passed: true, findings: [] } })
    expect(r.passed).toBe(true); expect(r.totalFindings).toBe(0)
  })
  it('fails when SAST finds critical issues', () => {
    const r = new SecurityAuditPipeline().evaluate({ sast: { passed: false, findings: [{ severity: 'critical', rule: 'sql-injection', file: 'api.ts', line: 42 }] }, sca: { passed: true, findings: [] }, secretScan: { passed: true, findings: [] } })
    expect(r.passed).toBe(false); expect(r.criticalCount).toBe(1)
  })
  it('generates remediation report', () => {
    const r = new SecurityAuditPipeline().evaluate({ sast: { passed: false, findings: [{ severity: 'high', rule: 'xss', file: 'page.tsx', line: 10 }] }, sca: { passed: false, findings: [{ severity: 'critical', rule: 'CVE-2024-001', file: 'package.json', line: 0 }] }, secretScan: { passed: true, findings: [] } })
    expect(r.report).toContain('xss'); expect(r.report).toContain('CVE-2024-001')
  })
})
