export interface MergeChecks {
  lintPassed: boolean
  typeCheckPassed: boolean
  testsPassed: boolean
  coverageMet: boolean
  coveragePercent: number
  securityPassed: boolean
  buildPassed: boolean
  reviewApproved: boolean
}

export interface MergeCheckResult {
  passed: boolean
  failures: string[]
}

export class MergeGateEvaluator {
  constructor(private coverageThreshold: number = 80) {}

  evaluate(checks: MergeChecks): MergeCheckResult {
    const failures: string[] = []
    if (!checks.lintPassed) failures.push('lint')
    if (!checks.typeCheckPassed) failures.push('type_check')
    if (!checks.testsPassed) failures.push('tests')
    if (!checks.coverageMet || checks.coveragePercent < this.coverageThreshold) failures.push('coverage')
    if (!checks.securityPassed) failures.push('security')
    if (!checks.buildPassed) failures.push('build')
    if (!checks.reviewApproved) failures.push('review')
    return { passed: failures.length === 0, failures }
  }
}
