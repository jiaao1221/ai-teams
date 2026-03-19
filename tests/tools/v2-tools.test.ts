import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { ImageGenerateTool } from '@/lib/agents/tools/image-generate'
import { DesignTokenTool } from '@/lib/agents/tools/design-token'
import { DatabaseTool } from '@/lib/agents/tools/database'
import { PackageManagerTool } from '@/lib/agents/tools/package-manager'
import { BrowserTool } from '@/lib/agents/tools/browser'
import { mkdtempSync, rmSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'

describe('ImageGenerateTool', () => {
  it('has correct name and definition', () => {
    const t = new ImageGenerateTool()
    expect(t.name).toBe('image_generate')
    expect(t.definition.parameters.properties).toHaveProperty('prompt')
  })
  it('returns placeholder when no API configured', async () => {
    const t = new ImageGenerateTool()
    const r = JSON.parse(await t.execute({ prompt: 'login page wireframe' }, '/tmp'))
    expect(r.placeholder).toBe(true)
  })
})

describe('DesignTokenTool', () => {
  let workDir: string
  beforeEach(() => { workDir = mkdtempSync(join(tmpdir(), 'dt-test-')) })
  afterEach(() => { rmSync(workDir, { recursive: true, force: true }) })

  it('sets and gets tokens', async () => {
    const t = new DesignTokenTool()
    await t.execute({ action: 'set', category: 'color', key: 'primary', value: '#007bff' }, workDir)
    const r = JSON.parse(await t.execute({ action: 'get', category: 'color', key: 'primary' }, workDir))
    expect(r.value).toBe('#007bff')
  })
  it('lists all tokens', async () => {
    const t = new DesignTokenTool()
    await t.execute({ action: 'set', category: 'font', key: 'body', value: 'Inter' }, workDir)
    const r = JSON.parse(await t.execute({ action: 'list' }, workDir))
    expect(r.tokens.font.body).toBe('Inter')
  })
})

describe('DatabaseTool', () => {
  it('has correct name', () => { expect(new DatabaseTool().name).toBe('database') })
  it('blocks destructive queries', async () => {
    const t = new DatabaseTool()
    const r = JSON.parse(await t.execute({ action: 'query', sql: 'DROP TABLE users' }, '/tmp'))
    expect(r.error).toContain('blocked')
  })
})

describe('PackageManagerTool', () => {
  it('has correct name', () => { expect(new PackageManagerTool().name).toBe('package_manager') })
  it('blocks publish commands', async () => {
    const t = new PackageManagerTool()
    const r = JSON.parse(await t.execute({ manager: 'npm', command: 'publish' }, '/tmp'))
    expect(r.error).toContain('blocked')
  })
})

describe('BrowserTool', () => {
  it('returns placeholder', async () => {
    const t = new BrowserTool()
    const r = JSON.parse(await t.execute({ action: 'screenshot', url: 'https://example.com' }, '/tmp'))
    expect(r.status).toBe('placeholder')
  })
})
