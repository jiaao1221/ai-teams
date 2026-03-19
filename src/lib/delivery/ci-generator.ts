export interface CIConfig { platform: 'github-actions' | 'gitlab-ci'; runtime: 'node' | 'python' | 'go'; testCommand: string; buildCommand: string; dockerImage: string; includeSecurityScan?: boolean }

export class CIPipelineGenerator {
  generate(config: CIConfig): string {
    if (config.platform === 'github-actions') return this.githubActions(config)
    return this.gitlabCI(config)
  }
  private githubActions(c: CIConfig): string {
    let yaml = `name: CI/CD Pipeline\non: [push, pull_request]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: ${c.testCommand}\n  build:\n    needs: test\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: ${c.buildCommand}\n      - run: docker build -t ${c.dockerImage} .\n`
    if (c.includeSecurityScan) yaml += `  security:\n    needs: test\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: npx audit-ci --critical\n`
    return yaml
  }
  private gitlabCI(c: CIConfig): string {
    let yaml = `stages:\n  - test\n  - build\ntest:\n  stage: test\n  script:\n    - ${c.testCommand}\nbuild:\n  stage: build\n  script:\n    - ${c.buildCommand}\n    - docker build -t ${c.dockerImage} .\n`
    if (c.includeSecurityScan) yaml += `security:\n  stage: test\n  script:\n    - npx audit-ci --critical\n`
    return yaml
  }
}
