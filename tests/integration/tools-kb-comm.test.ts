import { describe, it, expect } from 'vitest'
import { GitTool } from '@/lib/agents/tools/git'
import { HttpClientTool } from '@/lib/agents/tools/http-client'
import { WebSearchTool } from '@/lib/agents/tools/web-search'
import { DiagramTool } from '@/lib/agents/tools/diagram'
import { DesignTokenTool } from '@/lib/agents/tools/design-token'
import { ImageGenerateTool } from '@/lib/agents/tools/image-generate'
import { PackageManagerTool } from '@/lib/agents/tools/package-manager'
import { BrowserTool } from '@/lib/agents/tools/browser'
import { DatabaseTool } from '@/lib/agents/tools/database'
import { MessageRouter } from '@/lib/agents/message-router'
import { AgentTemplateRegistry, BUILT_IN_ROLES } from '@/lib/agents/templates'
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { execSync } from 'child_process'
import { join } from 'path'
import { tmpdir } from 'os'

describe('Tools Integration', () => {
  it('all tools have valid name and definition', () => {
    const tools = [
      new GitTool(), new HttpClientTool(), new WebSearchTool(),
      new DiagramTool(), new DesignTokenTool(), new ImageGenerateTool(),
      new PackageManagerTool(), new DatabaseTool(), new BrowserTool(),
    ]
    for (const tool of tools) {
      expect(tool.name).toBeTruthy()
      expect(tool.definition.name).toBe(tool.name)
      expect(tool.definition.parameters).toBeDefined()
      expect(typeof tool.execute).toBe('function')
    }
  })

  it('git tool: full branch workflow', async () => {
    const tool = new GitTool()
    const workDir = mkdtempSync(join(tmpdir(), 'git-int-'))
    try {
      execSync('git init && git config user.email "t@t.com" && git config user.name "T"', { cwd: workDir })
      writeFileSync(join(workDir, 'README.md'), '# Test')
      execSync('git add . && git commit -m "init"', { cwd: workDir })

      await tool.execute({ command: 'checkout -b feature/test' }, workDir)
      writeFileSync(join(workDir, 'feature.ts'), 'export const x = 1')
      await tool.execute({ command: 'add feature.ts' }, workDir)
      await tool.execute({ command: 'commit -m "add feature"' }, workDir)
      const log = await tool.execute({ command: 'log --oneline' }, workDir)
      expect(log).toContain('add feature')
      expect(log).toContain('init')
    } finally {
      rmSync(workDir, { recursive: true, force: true })
    }
  })

  it('git tool: blocks destructive commands', async () => {
    const tool = new GitTool()
    const workDir = mkdtempSync(join(tmpdir(), 'git-block-'))
    try {
      execSync('git init', { cwd: workDir })
      const result = await tool.execute({ command: 'push --force origin main' }, workDir)
      expect(result).toContain('blocked')
    } finally {
      rmSync(workDir, { recursive: true, force: true })
    }
  })

  it('design token tool: set and retrieve tokens', async () => {
    const tool = new DesignTokenTool()
    const workDir = mkdtempSync(join(tmpdir(), 'dt-int-'))
    try {
      await tool.execute({ action: 'set', category: 'color', key: 'primary', value: '#0066ff' }, workDir)
      await tool.execute({ action: 'set', category: 'font', key: 'heading', value: 'Inter Bold' }, workDir)
      const result = JSON.parse(await tool.execute({ action: 'list' }, workDir))
      expect(result.tokens.color.primary).toBe('#0066ff')
      expect(result.tokens.font.heading).toBe('Inter Bold')
    } finally {
      rmSync(workDir, { recursive: true, force: true })
    }
  })

  it('design token tool: get individual token', async () => {
    const tool = new DesignTokenTool()
    const workDir = mkdtempSync(join(tmpdir(), 'dt-get-'))
    try {
      await tool.execute({ action: 'set', category: 'spacing', key: 'base', value: '8px' }, workDir)
      const result = JSON.parse(await tool.execute({ action: 'get', category: 'spacing', key: 'base' }, workDir))
      expect(result.value).toBe('8px')
      const missing = JSON.parse(await tool.execute({ action: 'get', category: 'spacing', key: 'nonexistent' }, workDir))
      expect(missing.value).toBeNull()
    } finally {
      rmSync(workDir, { recursive: true, force: true })
    }
  })

  it('diagram tool generates mermaid for all types', async () => {
    const tool = new DiagramTool()
    const types = ['c4_context', 'flowchart', 'er_diagram', 'sequence', 'network_topology']
    for (const type of types) {
      const result = JSON.parse(await tool.execute({ type, content: 'A --> B' }, '/tmp'))
      expect(result.format).toBe('mermaid')
      expect(result.type).toBe(type)
      expect(result.content).toContain('mermaid')
    }
  })

  it('http client blocks SSRF attempts', async () => {
    const tool = new HttpClientTool()
    const blocked = [
      'http://localhost:8080',
      'http://127.0.0.1:3000',
      'http://169.254.169.254/metadata',
    ]
    for (const url of blocked) {
      const result = JSON.parse(await tool.execute({ url, method: 'GET' }, '/tmp'))
      expect(result.error).toBeTruthy()
      expect(result.error.toLowerCase()).toContain('blocked')
    }
  })

  it('http client rejects invalid URLs', async () => {
    const tool = new HttpClientTool()
    const result = JSON.parse(await tool.execute({ url: 'not-a-url', method: 'GET' }, '/tmp'))
    expect(result.error).toBeTruthy()
  })

  it('package manager blocks publish/login/token', async () => {
    const tool = new PackageManagerTool()
    const blocked = ['publish', 'login', 'token list']
    for (const cmd of blocked) {
      const result = JSON.parse(await tool.execute({ manager: 'npm', command: cmd }, '/tmp'))
      expect(result.error).toBeTruthy()
      expect(result.error.toLowerCase()).toContain('blocked')
    }
  })

  it('database tool blocks destructive queries without WHERE', async () => {
    const tool = new DatabaseTool()
    const result = JSON.parse(await tool.execute({ action: 'query', sql: 'DROP TABLE users' }, '/tmp'))
    expect(result.error).toContain('blocked')
  })

  it('browser tool returns placeholder response', async () => {
    const tool = new BrowserTool()
    const result = JSON.parse(await tool.execute({ action: 'screenshot', url: 'https://example.com' }, '/tmp'))
    expect(result.status).toBe('placeholder')
    expect(result.action).toBe('screenshot')
    expect(result.url).toBe('https://example.com')
  })

  it('image generate tool returns placeholder when no endpoint configured', async () => {
    const tool = new ImageGenerateTool()
    delete process.env.IMAGE_GENERATE_API_URL
    const result = JSON.parse(await tool.execute({ prompt: 'login form wireframe', style: 'wireframe' }, '/tmp'))
    expect(result.placeholder).toBe(true)
    expect(result.prompt).toBe('login form wireframe')
    expect(result.style).toBe('wireframe')
  })

  it('web search tool returns error when API unavailable', async () => {
    const tool = new WebSearchTool()
    // No real API configured — expect an error response, not a throw
    const result = JSON.parse(await tool.execute({ query: 'test query' }, '/tmp'))
    expect(result).toHaveProperty('error')
  })
})

describe('Agent Templates Integration', () => {
  const VALID_TOOLS = [
    'file_read', 'file_write', 'shell', 'git', 'web_search', 'http_client',
    'kb_query', 'browser', 'database', 'package_manager', 'image_generate',
    'design_token', 'diagram',
  ]

  it('all roles reference valid tools', () => {
    const registry = new AgentTemplateRegistry()
    for (const role of registry.getAll()) {
      for (const tool of role.tools) {
        expect(VALID_TOOLS, `role "${role.name}" references unknown tool "${tool}"`).toContain(tool)
      }
    }
  })

  it('each phase has at least one role', () => {
    const registry = new AgentTemplateRegistry()
    const phases = ['discovery', 'planning', 'detailed_design', 'implementing', 'security_audit', 'delivery', 'operations']
    for (const phase of phases) {
      expect(registry.getByPhase(phase).length, `phase "${phase}" has no roles`).toBeGreaterThanOrEqual(1)
    }
  })

  it('all built-in roles have required fields', () => {
    for (const role of Object.values(BUILT_IN_ROLES)) {
      expect(role.name).toBeTruthy()
      expect(role.displayName).toBeTruthy()
      expect(role.phase).toBeTruthy()
      expect(role.systemPrompt).toBeTruthy()
      expect(Array.isArray(role.tools)).toBe(true)
      expect(role.tools.length).toBeGreaterThan(0)
      expect(role.llmConfig.provider).toBeTruthy()
      expect(role.llmConfig.model).toBeTruthy()
    }
  })

  it('registry supports custom role registration', () => {
    const registry = new AgentTemplateRegistry()
    const custom = {
      name: 'custom_role',
      displayName: 'Custom Role',
      phase: 'implementing',
      systemPrompt: 'Custom prompt',
      tools: ['file_read', 'shell'],
      llmConfig: { provider: 'anthropic', model: 'claude-sonnet-4-6', temperature: 0.5, maxTokens: 4096 },
    }
    registry.register(custom)
    expect(registry.get('custom_role')).toEqual(custom)
    expect(registry.getByPhase('implementing').map(r => r.name)).toContain('custom_role')
  })
})

describe('Agent Communication Integration', () => {
  it('multi-agent conversation flow', () => {
    const router = new MessageRouter()
    const received: Record<string, any[]> = { qa: [], eng: [], reviewer: [] }
    router.register('qa', (msg) => received.qa.push(msg))
    router.register('eng', (msg) => received.eng.push(msg))
    router.register('reviewer', (msg) => received.reviewer.push(msg))

    // QA finds bug, tells engineer
    router.route({ type: 'direct_message', agentId: 'qa', targetAgentId: 'eng', payload: { bug: 'null pointer in auth' } })
    // Engineer fixes, tells reviewer
    router.route({ type: 'direct_message', agentId: 'eng', targetAgentId: 'reviewer', payload: { fix: 'added null check' } })
    // Reviewer approves, tells QA
    router.route({ type: 'direct_message', agentId: 'reviewer', targetAgentId: 'qa', payload: { status: 'approved' } })

    expect(received.eng).toHaveLength(1)
    expect(received.reviewer).toHaveLength(1)
    expect(received.qa).toHaveLength(1)
    expect(received.eng[0].payload.bug).toBe('null pointer in auth')
    expect(received.reviewer[0].payload.fix).toBe('added null check')
    expect(received.qa[0].payload.status).toBe('approved')
    expect(router.getHistory('qa', 'eng')).toHaveLength(1)
  })

  it('router returns false for unregistered target', () => {
    const router = new MessageRouter()
    router.register('sender', () => {})
    const result = router.route({ type: 'direct_message', agentId: 'sender', targetAgentId: 'nobody', payload: {} })
    expect(result).toBe(false)
  })

  it('router returns true for successful delivery', () => {
    const router = new MessageRouter()
    router.register('a', () => {})
    router.register('b', () => {})
    const result = router.route({ type: 'direct_message', agentId: 'a', targetAgentId: 'b', payload: {} })
    expect(result).toBe(true)
  })

  it('getHistory returns bidirectional messages', () => {
    const router = new MessageRouter()
    router.register('alice', () => {})
    router.register('bob', () => {})
    router.route({ type: 'direct_message', agentId: 'alice', targetAgentId: 'bob', payload: { msg: 1 } })
    router.route({ type: 'direct_message', agentId: 'bob', targetAgentId: 'alice', payload: { msg: 2 } })
    router.route({ type: 'direct_message', agentId: 'alice', targetAgentId: 'bob', payload: { msg: 3 } })
    expect(router.getHistory('alice', 'bob')).toHaveLength(3)
    expect(router.getHistory('bob', 'alice')).toHaveLength(3)
  })

  it('unregister removes agent from routing', () => {
    const router = new MessageRouter()
    const msgs: any[] = []
    router.register('sender', () => {})
    router.register('target', (m) => msgs.push(m))
    router.route({ type: 'direct_message', agentId: 'sender', targetAgentId: 'target', payload: { n: 1 } })
    router.unregister('target')
    expect(router.isRegistered('target')).toBe(false)
    const result = router.route({ type: 'direct_message', agentId: 'sender', targetAgentId: 'target', payload: { n: 2 } })
    expect(result).toBe(false)
    expect(msgs).toHaveLength(1)
  })
})
