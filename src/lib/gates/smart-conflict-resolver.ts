/**
 * Smart Conflict Resolver
 *
 * Intelligent conflict resolution with multiple strategies
 */

export interface Conflict {
  filePath: string
  baseContent: string
  agentAContent: string
  agentBContent: string
  agentAId: string
  agentBId: string
}

export interface SemanticContext {
  functionName?: string
  changeType?: 'query-modification' | 'import-addition' | 'interface-extension' | 'other'
}

export interface AffectedLines {
  base: number[]
  agentA: number[]
  agentB: number[]
}

export interface ConflictResolution {
  strategy: 'auto-merge' | 'take-one' | 'concatenate' | 'semantic-merge' | 'human-escalation'
  resolved: boolean
  content?: string
  canMerge?: boolean
  semanticContext?: SemanticContext
  affectedLines?: AffectedLines
  summary?: string
  escalationReason?: string
}

export interface BatchOptions {
  stopOnEscalation?: boolean
}

export class SmartConflictResolver {
  /**
   * Resolve a single conflict using appropriate strategy
   */
  async resolve(conflict: Conflict): Promise<ConflictResolution> {
    // Try auto-merge first (non-overlapping changes)
    if (this.canAutoMerge(conflict)) {
      return this.performAutoMerge(conflict)
    }

    // Check if changes are identical
    if (conflict.agentAContent === conflict.agentBContent) {
      return this.performTakeOne(conflict)
    }

    // Try semantic analysis
    const semanticContext = this.analyzeSemantics(conflict)

    // Check for import additions (can merge)
    if (semanticContext.changeType === 'import-addition') {
      return this.performImportMerge(conflict, semanticContext)
    }

    // Check for interface extensions (can merge)
    if (semanticContext.changeType === 'interface-extension') {
      return this.performInterfaceMerge(conflict, semanticContext)
    }

    // Check for business logic conflicts (must check before concatenate)
    if (this.isBusinessLogicConflict(conflict)) {
      // Check if it's a simple addition or actual logic conflict
      if (!this.canAutoMerge(conflict)) {
        return this.escalateToHuman(conflict, 'Business logic conflict requires human review')
      }
    }

    // Check for concatenatable changes (independent additions)
    if (this.canConcatenate(conflict)) {
      return this.performConcatenate(conflict)
    }

    // Check for delete vs modify conflict
    if (this.isDeleteVsModify(conflict)) {
      return this.escalateToHuman(conflict, 'Delete vs modify conflict requires human decision')
    }

    // Default to escalation
    return this.escalateToHuman(conflict, 'Complex conflict requires human review')
  }

  /**
   * Resolve multiple conflicts in batch
   */
  async resolveBatch(
    conflicts: Conflict[],
    options: BatchOptions = {}
  ): Promise<ConflictResolution[]> {
    const results: ConflictResolution[] = []

    for (const conflict of conflicts) {
      const result = await this.resolve(conflict)
      results.push(result)

      // Stop on first escalation if configured
      if (options.stopOnEscalation && result.strategy === 'human-escalation') {
        break
      }
    }

    return results
  }

  /**
   * Check if changes can be auto-merged (non-overlapping)
   */
  private canAutoMerge(conflict: Conflict): boolean {
    const baseLines = conflict.baseContent.split('\n')
    const agentALines = conflict.agentAContent.split('\n')
    const agentBLines = conflict.agentBContent.split('\n')

    // Get changed lines for each agent
    const changedLinesA = this.getChangedLines(baseLines, agentALines)
    const changedLinesB = this.getChangedLines(baseLines, agentBLines)

    // Check if changes overlap
    for (const lineA of changedLinesA) {
      for (const lineB of changedLinesB) {
        if (lineA === lineB) {
          return false
        }
      }
    }

    // Changes are on different lines - can auto-merge
    return true
  }

  /**
   * Perform auto-merge of non-overlapping changes
   */
  private performAutoMerge(conflict: Conflict): ConflictResolution {
    const baseLines = conflict.baseContent.split('\n')
    const agentALines = conflict.agentAContent.split('\n')
    const agentBLines = conflict.agentBContent.split('\n')

    // Get changes from both agents
    const changesA = this.extractChanges(baseLines, agentALines)
    const changesB = this.extractChanges(baseLines, agentBLines)

    // Apply all changes to base
    const mergedLines = [...baseLines]

    // Apply agent A changes
    for (const change of changesA) {
      if (change.type === 'addition') {
        mergedLines.splice(change.line, 0, ...change.lines)
      } else if (change.type === 'modification') {
        for (let i = 0; i < change.lines.length; i++) {
          mergedLines[change.line + i] = change.lines[i]
        }
      }
    }

    // Apply agent B changes (adjusting for agent A changes)
    for (const change of changesB) {
      if (change.type === 'addition') {
        mergedLines.splice(change.line, 0, ...change.lines)
      } else if (change.type === 'modification') {
        for (let i = 0; i < change.lines.length; i++) {
          if (change.line + i < mergedLines.length) {
            mergedLines[change.line + i] = change.lines[i]
          }
        }
      }
    }

    return {
      strategy: 'auto-merge',
      resolved: true,
      content: mergedLines.join('\n'),
      semanticContext: this.analyzeSemantics(conflict),
      affectedLines: this.calculateAffectedLines(conflict),
      summary: this.generateSummary(conflict, 'auto-merge'),
    }
  }

  /**
   * Take one version (when both made identical changes)
   */
  private performTakeOne(conflict: Conflict): ConflictResolution {
    return {
      strategy: 'take-one',
      resolved: true,
      content: conflict.agentAContent,
      semanticContext: this.analyzeSemantics(conflict),
      summary: this.generateSummary(conflict, 'take-one'),
    }
  }

  /**
   * Check if changes can be concatenated
   */
  private canConcatenate(conflict: Conflict): boolean {
    // Check if both added independent array/object entries
    const baseContent = conflict.baseContent.trim()
    const agentAContent = conflict.agentAContent.trim()
    const agentBContent = conflict.agentBContent.trim()

    // Simple heuristic: if both added lines at different positions
    const baseLines = baseContent.split('\n')
    const agentALines = agentAContent.split('\n')
    const agentBLines = agentBContent.split('\n')

    // If both added content but in different areas
    const aAdded = agentALines.filter((l) => !baseLines.includes(l))
    const bAdded = agentBLines.filter((l) => !baseLines.includes(l))

    return aAdded.length > 0 && bAdded.length > 0
  }

  /**
   * Perform concatenation merge
   */
  private performConcatenate(conflict: Conflict): ConflictResolution {
    const baseLines = conflict.baseContent.split('\n')
    const agentALines = conflict.agentAContent.split('\n')
    const agentBLines = conflict.agentBContent.split('\n')

    // Get additions from both
    const aAdded = agentALines.filter((l) => !baseLines.includes(l))
    const bAdded = agentBLines.filter((l) => !baseLines.includes(l))

    // Combine
    const merged = [...baseLines, ...aAdded, ...bAdded]

    return {
      strategy: 'concatenate',
      resolved: true,
      content: merged.join('\n'),
      semanticContext: this.analyzeSemantics(conflict),
      summary: this.generateSummary(conflict, 'concatenate'),
    }
  }

  /**
   * Merge import statement additions
   */
  private performImportMerge(
    conflict: Conflict,
    context: SemanticContext
  ): ConflictResolution {
    // Combine imports from both versions
    const importRegex = /import\s+{([^}]+)}\s+from\s+['"]([^'"]+)['"];?/

    const aMatch = conflict.agentAContent.match(importRegex)
    const bMatch = conflict.agentBContent.match(importRegex)

    if (aMatch && bMatch && aMatch[2] === bMatch[2]) {
      // Same import source, combine imports
      const aImports = aMatch[1].split(',').map((s) => s.trim())
      const bImports = bMatch[1].split(',').map((s) => s.trim())
      const combined = [...new Set([...aImports, ...bImports])]

      const merged = `import { ${combined.join(', ')} } from '${aMatch[2]}';`

      return {
        strategy: 'semantic-merge',
        resolved: true,
        content: merged,
        semanticContext: context,
        canMerge: true,
        summary: this.generateSummary(conflict, 'semantic-merge'),
      }
    }

    return this.escalateToHuman(conflict, 'Complex import conflict')
  }

  /**
   * Merge interface extensions
   */
  private performInterfaceMerge(
    conflict: Conflict,
    context: SemanticContext
  ): ConflictResolution {
    const baseLines = conflict.baseContent.split('\n')
    const agentALines = conflict.agentAContent.split('\n')
    const agentBLines = conflict.agentBContent.split('\n')

    // Get added properties from both
    const aProps = agentALines.filter((l) => !baseLines.includes(l) && l.includes(':'))
    const bProps = agentBLines.filter((l) => !baseLines.includes(l) && l.includes(':'))

    // Combine unique properties
    const mergedProps = [...new Set([...aProps, ...bProps])]

    // Reconstruct interface
    const interfaceName = this.extractInterfaceName(conflict.baseContent)
    const merged = [`interface ${interfaceName} {`, ...mergedProps, '}']

    return {
      strategy: 'semantic-merge',
      resolved: true,
      content: merged.join('\n'),
      semanticContext: context,
      canMerge: true,
      summary: this.generateSummary(conflict, 'semantic-merge'),
    }
  }

  /**
   * Escalate conflict to human resolution
   */
  private escalateToHuman(conflict: Conflict, reason: string): ConflictResolution {
    return {
      strategy: 'human-escalation',
      resolved: false,
      semanticContext: this.analyzeSemantics(conflict),
      affectedLines: this.calculateAffectedLines(conflict),
      escalationReason: reason,
      summary: this.generateSummary(conflict, 'human-escalation', reason),
    }
  }

  /**
   * Analyze semantic context of changes
   */
  private analyzeSemantics(conflict: Conflict): SemanticContext {
    const context: SemanticContext = {}

    // Extract function name if present
    const functionMatch = conflict.baseContent.match(/function\s+(\w+)/)
    if (functionMatch) {
      context.functionName = functionMatch[1]
    }

    // Detect change type
    if (conflict.baseContent.includes('import') && conflict.agentAContent.includes('import')) {
      context.changeType = 'import-addition'
    } else if (conflict.baseContent.includes('interface') || conflict.baseContent.includes('type ')) {
      context.changeType = 'interface-extension'
    } else if (conflict.baseContent.includes('db.query') || conflict.baseContent.includes('SELECT')) {
      context.changeType = 'query-modification'
    } else {
      context.changeType = 'other'
    }

    return context
  }

  /**
   * Check if this is a delete vs modify conflict
   */
  private isDeleteVsModify(conflict: Conflict): boolean {
    const aEmpty = conflict.agentAContent.trim().length === 0
    const bEmpty = conflict.agentBContent.trim().length === 0
    const baseEmpty = conflict.baseContent.trim().length === 0

    return (aEmpty || bEmpty) && !baseEmpty
  }

  /**
   * Check if this is a business logic conflict
   */
  private isBusinessLogicConflict(conflict: Conflict): boolean {
    const content = conflict.baseContent.toLowerCase()

    // Check for business logic indicators
    const indicators = [
      'price',
      'cost',
      'calculate',
      'tax',
      'discount',
      'total',
      'amount',
      'payment',
    ]

    return indicators.some((indicator) => content.includes(indicator))
  }

  /**
   * Get list of changed line numbers
   */
  private getChangedLines(base: string[], modified: string[]): number[] {
    const changed: number[] = []

    for (let i = 0; i < Math.max(base.length, modified.length); i++) {
      if (base[i] !== modified[i]) {
        changed.push(i)
      }
    }

    return changed
  }

  /**
   * Extract changes between base and modified
   */
  private extractChanges(
    base: string[],
    modified: string[]
  ): Array<{ type: 'addition' | 'modification'; line: number; lines: string[] }> {
    const changes: Array<{ type: 'addition' | 'modification'; line: number; lines: string[] }> = []

    let i = 0
    while (i < modified.length) {
      if (i >= base.length || base[i] !== modified[i]) {
        // Find run of changed lines
        const start = i
        while (i < modified.length && (i >= base.length || base[i] !== modified[i])) {
          i++
        }

        const type = start >= base.length ? 'addition' : 'modification'
        changes.push({
          type,
          line: start,
          lines: modified.slice(start, i),
        })
      } else {
        i++
      }
    }

    return changes
  }

  /**
   * Calculate affected lines for all versions
   */
  private calculateAffectedLines(conflict: Conflict): AffectedLines {
    const baseLines = conflict.baseContent.split('\n')
    const agentALines = conflict.agentAContent.split('\n')
    const agentBLines = conflict.agentBContent.split('\n')

    return {
      base: this.getChangedLines(baseLines, agentALines),
      agentA: this.getChangedLines(baseLines, agentALines),
      agentB: this.getChangedLines(baseLines, agentBLines),
    }
  }

  /**
   * Extract interface name from content
   */
  private extractInterfaceName(content: string): string {
    const match = content.match(/interface\s+(\w+)/)
    return match ? match[1] : 'Unknown'
  }

  /**
   * Generate human-readable summary of conflict
   */
  private generateSummary(
    conflict: Conflict,
    strategy: string,
    reason?: string
  ): string {
    const parts = [
      `Conflict in ${conflict.filePath}`,
      `between ${conflict.agentAId} and ${conflict.agentBId}`,
      `resolved using ${strategy}`,
    ]

    if (reason) {
      parts.push(`(${reason})`)
    }

    return parts.join(' ')
  }
}
