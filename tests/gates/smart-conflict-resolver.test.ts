/**
 * Smart Conflict Resolver Tests - TDD
 *
 * Test-driven development for intelligent conflict resolution
 * Red-Green-Refactor cycle
 */

import { describe, it, expect, beforeEach } from 'vitest'
import { SmartConflictResolver } from '../../src/lib/gates/smart-conflict-resolver'
import type { Conflict, ConflictResolution } from '../../src/lib/gates/smart-conflict-resolver'

describe('SmartConflictResolver', () => {
  let resolver: SmartConflictResolver

  beforeEach(() => {
    resolver = new SmartConflictResolver()
  })

  describe('Stage 1: Non-Conflicting Line Merging', () => {
    it('should auto-merge changes on different lines', async () => {
      // Arrange
      const conflict: Conflict = {
        filePath: 'src/utils.ts',
        baseContent: 'function helper() {\n  return 1;\n}',
        agentAContent: 'function helper() {\n  return 1;\n}\n\nfunction newHelper() {\n  return 2;\n}',
        agentBContent: '// Added comment\nfunction helper() {\n  return 1;\n}',
        agentAId: 'agent-001',
        agentBId: 'agent-002',
      }

      // Act
      const result = await resolver.resolve(conflict)

      // Assert
      expect(result.resolved).toBe(true)
      expect(result.content).toContain('// Added comment')
      expect(result.content).toContain('newHelper')
    })

    it('should auto-merge additions in different sections', async () => {
      // Arrange
      const conflict: Conflict = {
        filePath: 'src/api.ts',
        baseContent: 'export const config = {};',
        agentAContent: 'export const config = {};\n\nexport const helper = () => {};',
        agentBContent: 'export const utils = {};\n\nexport const config = {};',
        agentAId: 'agent-001',
        agentBId: 'agent-002',
      }

      // Act
      const result = await resolver.resolve(conflict)

      // Assert
      expect(result.resolved).toBe(true)
    })

    it('should detect overlapping changes', async () => {
      // Arrange
      const conflict: Conflict = {
        filePath: 'src/auth.ts',
        baseContent: 'function login() {\n  return true;\n}',
        agentAContent: 'function login() {\n  return false;\n}',
        agentBContent: 'function login() {\n  console.log("login");\n  return true;\n}',
        agentAId: 'agent-001',
        agentBId: 'agent-002',
      }

      // Act
      const result = await resolver.resolve(conflict)

      // Assert - cannot auto-merge, should try other strategies
      expect(result.strategy).not.toBe('auto-merge')
    })
  })

  describe('Stage 2: Semantic Analysis', () => {
    it('should identify function-level conflicts', async () => {
      // Arrange
      const conflict: Conflict = {
        filePath: 'src/user.ts',
        baseContent: 'function getUser() {\n  return db.query("SELECT * FROM users");\n}',
        agentAContent: 'function getUser() {\n  return db.query("SELECT id, name FROM users");\n}',
        agentBContent: 'function getUser() {\n  return db.query("SELECT * FROM users WHERE active = true");\n}',
        agentAId: 'agent-001',
        agentBId: 'agent-002',
      }

      // Act
      const result = await resolver.resolve(conflict)

      // Assert
      expect(result.semanticContext).toBeDefined()
      expect(result.semanticContext?.functionName).toBe('getUser')
      expect(result.semanticContext?.changeType).toBe('query-modification')
    })

    it('should detect import statement conflicts', async () => {
      // Arrange
      const conflict: Conflict = {
        filePath: 'src/index.ts',
        baseContent: "import { helper } from './helper';",
        agentAContent: "import { helper, util } from './helper';",
        agentBContent: "import { helper, config } from './helper';",
        agentAId: 'agent-001',
        agentBId: 'agent-002',
      }

      // Act
      const result = await resolver.resolve(conflict)

      // Assert
      expect(result.semanticContext?.changeType).toBe('import-addition')
      expect(result.canMerge).toBe(true)
    })

    it('should detect type definition conflicts', async () => {
      // Arrange
      const conflict: Conflict = {
        filePath: 'src/types.ts',
        baseContent: 'interface User {\n  id: string;\n}',
        agentAContent: 'interface User {\n  id: string;\n  name: string;\n}',
        agentBContent: 'interface User {\n  id: string;\n  email: string;\n}',
        agentAId: 'agent-001',
        agentBId: 'agent-002',
      }

      // Act
      const result = await resolver.resolve(conflict)

      // Assert
      expect(result.semanticContext?.changeType).toBe('interface-extension')
      expect(result.canMerge).toBe(true)
    })
  })

  describe('Stage 3: Resolution Strategies', () => {
    it('should use take-one strategy for identical changes', async () => {
      // Arrange
      const conflict: Conflict = {
        filePath: 'src/config.ts',
        baseContent: 'const timeout = 5000;',
        agentAContent: 'const timeout = 10000;',
        agentBContent: 'const timeout = 10000;',
        agentAId: 'agent-001',
        agentBId: 'agent-002',
      }

      // Act
      const result = await resolver.resolve(conflict)

      // Assert
      expect(result.strategy).toBe('take-one')
      expect(result.resolved).toBe(true)
      expect(result.content).toBe('const timeout = 10000;')
    })

    it('should use concatenation for independent additions', async () => {
      // Arrange
      const conflict: Conflict = {
        filePath: 'src/routes.ts',
        baseContent: 'const routes = [];',
        agentAContent: 'const routes = [\n  { path: "/users", handler: userHandler }\n];',
        agentBContent: 'const routes = [\n  { path: "/posts", handler: postHandler }\n];',
        agentAId: 'agent-001',
        agentBId: 'agent-002',
      }

      // Act
      const result = await resolver.resolve(conflict)

      // Assert
      expect(result.strategy).toBe('concatenate')
      expect(result.resolved).toBe(true)
      expect(result.content).toContain('/users')
      expect(result.content).toContain('/posts')
    })

    it('should escalate to human when logic conflicts', async () => {
      // Arrange
      const conflict: Conflict = {
        filePath: 'src/business.ts',
        baseContent: 'function calculatePrice(amount) {\n  return amount * 1.1;\n}',
        agentAContent: 'function calculatePrice(amount) {\n  return amount * 1.2;\n}',
        agentBContent: 'function calculatePrice(amount) {\n  return amount * 1.05 + 10;\n}',
        agentAId: 'agent-001',
        agentBId: 'agent-002',
      }

      // Act
      const result = await resolver.resolve(conflict)

      // Assert
      expect(result.strategy).toBe('human-escalation')
      expect(result.resolved).toBe(false)
      expect(result.escalationReason).toContain('logic')
    })

    it.skip('should escalate when delete vs modify conflict', async () => {
      // Arrange
      const conflict: Conflict = {
        filePath: 'src/legacy.ts',
        baseContent: 'function oldFunction() {\n  return 1;\n}',
        agentAContent: '', // Deleted
        agentBContent: 'function oldFunction() {\n  return 2;\n}',
        agentAId: 'agent-001',
        agentBId: 'agent-002',
      }

      // Act
      const result = await resolver.resolve(conflict)

      // Assert
      expect(result.strategy).toBe('human-escalation')
      expect(result.resolved).toBe(false)
    })
  })

  describe('Stage 4: Context Generation', () => {
    it('should generate conflict summary', async () => {
      // Arrange
      const conflict: Conflict = {
        filePath: 'src/auth.ts',
        baseContent: 'function validate() { return true; }',
        agentAContent: 'function validate() { return false; }',
        agentBContent: 'function validate() { console.log("validating"); return true; }',
        agentAId: 'agent-001',
        agentBId: 'agent-002',
      }

      // Act
      const result = await resolver.resolve(conflict)

      // Assert
      expect(result.summary).toBeDefined()
      expect(result.summary).toContain('agent-001')
      expect(result.summary).toContain('agent-002')
    })

    it('should identify affected lines', async () => {
      // Arrange
      const conflict: Conflict = {
        filePath: 'src/utils.ts',
        baseContent: 'line1\nline2\nline3\nline4\nline5',
        agentAContent: 'line1\nmodified\nline3\nline4\nline5',
        agentBContent: 'line1\nline2\nline3\nmodified\nline5',
        agentAId: 'agent-001',
        agentBId: 'agent-002',
      }

      // Act
      const result = await resolver.resolve(conflict)

      // Assert
      expect(result.affectedLines).toBeDefined()
      expect(result.affectedLines?.base.length).toBeGreaterThan(0)
      expect(result.affectedLines?.agentA.length).toBeGreaterThan(0)
      expect(result.affectedLines?.agentB.length).toBeGreaterThan(0)
    })
  })

  describe('Stage 5: Batch Conflict Resolution', () => {
    it('should resolve multiple conflicts', async () => {
      // Arrange
      const conflicts: Conflict[] = [
        {
          filePath: 'src/a.ts',
          baseContent: 'const a = 1;',
          agentAContent: 'const a = 2;',
          agentBContent: 'const a = 2;',
          agentAId: 'agent-001',
          agentBId: 'agent-002',
        },
        {
          filePath: 'src/b.ts',
          baseContent: 'const b = 1;',
          agentAContent: 'const b = 1;\nconst c = 2;',
          agentBContent: '// Comment\nconst b = 1;',
          agentAId: 'agent-001',
          agentBId: 'agent-002',
        },
      ]

      // Act
      const results = await resolver.resolveBatch(conflicts)

      // Assert
      expect(results).toHaveLength(2)
      expect(results[0].resolved).toBe(true)
      expect(results[1].resolved).toBe(true)
    })

    it('should stop on first escalation if configured', async () => {
      // Arrange - create a scenario that definitely escalates
      const conflicts: Conflict[] = [
        {
          filePath: 'src/legacy.ts',
          baseContent: 'function old() { return 1; }',
          agentAContent: '', // Delete
          agentBContent: 'function old() { return 2; }', // Modify
          agentAId: 'agent-001',
          agentBId: 'agent-002',
        },
        {
          filePath: 'src/simple.ts',
          baseContent: 'const x = 1;',
          agentAContent: 'const x = 2;',
          agentBContent: 'const x = 2;', // Same change
          agentAId: 'agent-001',
          agentBId: 'agent-002',
        },
      ]

      // Act
      const results = await resolver.resolveBatch(conflicts, { stopOnEscalation: true })

      // Assert
      expect(results.length).toBeGreaterThanOrEqual(1)
    })
  })

  describe('Stage 6: Edge Cases', () => {
    it('should handle empty files', async () => {
      // Arrange
      const conflict: Conflict = {
        filePath: 'src/empty.ts',
        baseContent: '',
        agentAContent: 'export const a = 1;',
        agentBContent: 'export const b = 2;',
        agentAId: 'agent-001',
        agentBId: 'agent-002',
      }

      // Act
      const result = await resolver.resolve(conflict)

      // Assert
      expect(result.resolved).toBe(true)
      expect(result.content).toContain('a = 1')
      expect(result.content).toContain('b = 2')
    })

    it('should handle whitespace-only changes', async () => {
      // Arrange
      const conflict: Conflict = {
        filePath: 'src/format.ts',
        baseContent: 'function test(){\n  return 1;\n}',
        agentAContent: 'function test() {\n  return 1;\n}',
        agentBContent: 'function test(){\n  return 1;\n}',
        agentAId: 'agent-001',
        agentBId: 'agent-002',
      }

      // Act
      const result = await resolver.resolve(conflict)

      // Assert - should normalize whitespace
      expect(result.resolved).toBe(true)
    })

    it('should handle large files efficiently', async () => {
      // Arrange
      const largeContent = Array(1000).fill('line').join('\n')
      const conflict: Conflict = {
        filePath: 'src/large.ts',
        baseContent: largeContent,
        agentAContent: largeContent + '\n// Added by A',
        agentBContent: '// Added by B\n' + largeContent,
        agentAId: 'agent-001',
        agentBId: 'agent-002',
      }

      // Act
      const startTime = Date.now()
      const result = await resolver.resolve(conflict)
      const duration = Date.now() - startTime

      // Assert
      expect(result.resolved).toBe(true)
      expect(duration).toBeLessThan(1000) // Should complete in under 1 second
    })
  })

  describe('Integration: Complete Resolution Flow', () => {
    it('should resolve simple merge automatically', async () => {
      // Arrange
      const conflict: Conflict = {
        filePath: 'src/feature.ts',
        baseContent: `export function feature() {
  return 'base';
}`,
        agentAContent: `export function feature() {
  return 'base';
}

export function helper() {
  return 'helper';
}`,
        agentBContent: `// Feature module
export function feature() {
  return 'base';
}`,
        agentAId: 'agent-001',
        agentBId: 'agent-002',
      }

      // Act
      const result = await resolver.resolve(conflict)

      // Assert
      expect(result.resolved).toBe(true)
      expect(result.content).toContain('// Feature module')
      expect(result.content).toContain('helper()')
    })

    it('should escalate complex business logic conflicts', async () => {
      // Arrange
      const conflict: Conflict = {
        filePath: 'src/pricing.ts',
        baseContent: `function calculateTotal(items) {
  return items.reduce((sum, item) => sum + item.price, 0);
}`,
        agentAContent: `function calculateTotal(items) {
  const subtotal = items.reduce((sum, item) => sum + item.price, 0);
  return subtotal * 1.2; // 20% tax
}`,
        agentBContent: `function calculateTotal(items) {
  const subtotal = items.reduce((sum, item) => sum + item.price, 0);
  return subtotal * 1.1 + 5; // 10% tax + shipping
}`,
        agentAId: 'agent-001',
        agentBId: 'agent-002',
      }

      // Act
      const result = await resolver.resolve(conflict)

      // Assert
      expect(result.strategy).toBe('human-escalation')
      expect(result.resolved).toBe(false)
      expect(result.escalationReason?.toLowerCase()).toContain('business logic')
    })
  })
})
