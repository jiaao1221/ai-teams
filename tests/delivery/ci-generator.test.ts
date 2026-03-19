import { describe, it, expect } from 'vitest'
import { CIPipelineGenerator } from '@/lib/delivery/ci-generator'

describe('CIPipelineGenerator', () => {
  it('generates GitHub Actions workflow', () => {
    const yaml = new CIPipelineGenerator().generate({ platform: 'github-actions', runtime: 'node', testCommand: 'npm test', buildCommand: 'npm run build', dockerImage: 'app:latest' })
    expect(yaml).toContain('name:'); expect(yaml).toContain('npm test'); expect(yaml).toContain('docker')
  })
  it('generates GitLab CI config', () => {
    const yaml = new CIPipelineGenerator().generate({ platform: 'gitlab-ci', runtime: 'node', testCommand: 'npm test', buildCommand: 'npm run build', dockerImage: 'app:latest' })
    expect(yaml).toContain('stages:'); expect(yaml).toContain('test')
  })
  it('includes security scan stage', () => {
    const yaml = new CIPipelineGenerator().generate({ platform: 'github-actions', runtime: 'node', testCommand: 'npm test', buildCommand: 'npm run build', dockerImage: 'app:latest', includeSecurityScan: true })
    expect(yaml).toContain('security')
  })
})
