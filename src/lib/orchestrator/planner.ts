export interface PlannedTask {
  id: string;
  name: string;
  description: string;
  testFile: string;
  implFile: string;
  dependencies: string[];
}

export interface TaskPlan {
  tasks: PlannedTask[];
}

export interface DependencyGraph {
  getInDegree(taskId: string): number;
  getReadyTasks(): string[];
  markCompleted(taskId: string): void;
  hasMoreTasks(): boolean;
}

export interface ValidationResult {
  valid: boolean;
  issues: string[];
}

class SimpleDependencyGraph implements DependencyGraph {
  private inDegree = new Map<string, number>();
  private dependencies = new Map<string, string[]>();
  private dependents = new Map<string, string[]>();
  private completed = new Set<string>();

  constructor(tasks: PlannedTask[]) {
    // Initialize in-degree for all tasks
    for (const task of tasks) {
      this.inDegree.set(task.id, task.dependencies.length);
      this.dependencies.set(task.id, task.dependencies);
      this.dependents.set(task.id, []);
    }

    // Build reverse dependency map
    for (const task of tasks) {
      for (const dep of task.dependencies) {
        const deps = this.dependents.get(dep) || [];
        deps.push(task.id);
        this.dependents.set(dep, deps);
      }
    }
  }

  getInDegree(taskId: string): number {
    return this.inDegree.get(taskId) || 0;
  }

  getReadyTasks(): string[] {
    const ready: string[] = [];
    for (const [taskId, degree] of this.inDegree) {
      if (degree === 0 && !this.completed.has(taskId)) {
        ready.push(taskId);
      }
    }
    return ready;
  }

  markCompleted(taskId: string): void {
    this.completed.add(taskId);
    // Decrease in-degree for dependent tasks
    const deps = this.dependents.get(taskId) || [];
    for (const dependent of deps) {
      const current = this.inDegree.get(dependent) || 0;
      this.inDegree.set(dependent, current - 1);
    }
  }

  hasMoreTasks(): boolean {
    return this.completed.size < this.inDegree.size;
  }
}

export class Planner {
  static parseTasks(planningOutput: string): TaskPlan {
    // Try extracting JSON from markdown code block first
    const codeBlockMatch = planningOutput.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
    if (codeBlockMatch) {
      try {
        const parsed = JSON.parse(codeBlockMatch[1]);
        if (parsed.tasks && Array.isArray(parsed.tasks)) {
          const tasks = this.normalizeTasks(parsed.tasks);
          this.validateTasks(tasks);
          return { tasks };
        }
      } catch {
        // Not valid JSON in code block, continue to other formats
      }
    }

    // Try JSON format directly
    try {
      const parsed = JSON.parse(planningOutput);
      if (parsed.tasks && Array.isArray(parsed.tasks)) {
        const tasks = this.normalizeTasks(parsed.tasks);
        this.validateTasks(tasks);
        return { tasks };
      }
    } catch {
      // Not JSON, try markdown format
    }

    // Parse markdown format
    const tasks: PlannedTask[] = [];
    const taskBlocks = planningOutput.split(/### Task \d+:/g).slice(1);

    if (taskBlocks.length === 0) {
      throw new Error("Invalid task structure: no tasks found");
    }

    for (let i = 0; i < taskBlocks.length; i++) {
      const block = taskBlocks[i];
      const lines = block.split("\n").map((l) => l.trim());

      const name = lines[0]?.trim() || `Task ${i + 1}`;
      const description =
        lines.find((l) => l.startsWith("- Description:"))?.replace("- Description:", "").trim() || "";
      let testFile =
        lines.find((l) => l.startsWith("- Test File:"))?.replace("- Test File:", "").trim() || "";
      let implFile =
        lines.find((l) => l.startsWith("- Implementation File:"))?.replace("- Implementation File:", "").trim() ||
        lines.find((l) => l.startsWith("- Impl File:"))?.replace("- Impl File:", "").trim() ||
        "";

      // Infer file paths if missing
      if (!testFile || !implFile) {
        const inferred = this.inferFilePaths(name);
        if (!testFile) testFile = inferred.testFile;
        if (!implFile) implFile = inferred.implFile;
      }

      const depLine = lines.find((l) => l.startsWith("- Dependencies:"));
      let dependencies: string[] = [];
      if (depLine) {
        const depStr = depLine.replace("- Dependencies:", "").trim();
        if (depStr && depStr !== "[]") {
          dependencies = depStr
            .replace(/[\[\]]/g, "")
            .split(",")
            .map((d) => d.trim())
            .filter((d) => d)
            .map((d) => d.replace(/^Task\s+/, "task-"));
        }
      }

      tasks.push({
        id: `task-${i + 1}`,
        name,
        description,
        testFile,
        implFile,
        dependencies,
      });
    }

    this.validateTasks(tasks);
    return { tasks };
  }

  /**
   * Normalize tasks by adding auto-generated IDs and inferring missing fields
   */
  private static normalizeTasks(tasks: Array<Partial<PlannedTask>>): PlannedTask[] {
    return tasks.map((task, index) => {
      const id = task.id || `task-${index + 1}`;
      const name = task.name || `Task ${index + 1}`;
      const description = task.description || "";

      // Infer file paths if missing
      let testFile = task.testFile || "";
      let implFile = task.implFile || "";
      if (!testFile || !implFile) {
        const inferred = this.inferFilePaths(name);
        if (!testFile) testFile = inferred.testFile;
        if (!implFile) implFile = inferred.implFile;
      }

      const dependencies = task.dependencies || [];

      return {
        id,
        name,
        description,
        testFile,
        implFile,
        dependencies,
      };
    });
  }

  /**
   * Infer test and implementation file paths from task name
   */
  private static inferFilePaths(taskName: string): { testFile: string; implFile: string } {
    // Convert task name to kebab-case
    const kebabName = taskName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    return {
      testFile: `tests/${kebabName}.test.ts`,
      implFile: `src/${kebabName}.ts`,
    };
  }

  private static validateTasks(tasks: PlannedTask[]): void {
    for (const task of tasks) {
      if (!task.id || !task.name || !task.description) {
        throw new Error(`Invalid task: missing required fields (id, name, or description)`);
      }
    }

    // Check for circular dependencies
    const visited = new Set<string>();
    const recursionStack = new Set<string>();

    const hasCycle = (taskId: string, taskMap: Map<string, PlannedTask>): boolean => {
      visited.add(taskId);
      recursionStack.add(taskId);

      const task = taskMap.get(taskId);
      if (task) {
        for (const dep of task.dependencies) {
          if (!visited.has(dep)) {
            if (hasCycle(dep, taskMap)) return true;
          } else if (recursionStack.has(dep)) {
            return true;
          }
        }
      }

      recursionStack.delete(taskId);
      return false;
    };

    const taskMap = new Map(tasks.map((t) => [t.id, t]));
    for (const task of tasks) {
      if (!visited.has(task.id)) {
        if (hasCycle(task.id, taskMap)) {
          throw new Error("Circular dependency detected in tasks");
        }
      }
    }
  }

  static buildDependencyGraph(plan: TaskPlan): DependencyGraph {
    // Validate for circular dependencies before building
    this.validateTasks(plan.tasks);
    return new SimpleDependencyGraph(plan.tasks);
  }

  static validateTaskGranularity(plan: TaskPlan): ValidationResult {
    const issues: string[] = [];

    for (const task of plan.tasks) {
      // Check description is specific enough
      if (task.description.length < 20) {
        issues.push(`Task "${task.name}" has vague description: too short`);
      }

      // Check description contains actionable verbs
      const actionableWords = ["implement", "create", "add", "build", "write", "setup", "configure"];
      const hasActionable = actionableWords.some((word) =>
        task.description.toLowerCase().includes(word)
      );
      if (!hasActionable) {
        issues.push(`Task "${task.name}" description lacks actionable verb`);
      }

      // Check file paths are reasonable
      if (!task.implFile || !task.implFile.includes(".")) {
        issues.push(`Task "${task.name}" has invalid implementation file path`);
      }
    }

    return {
      valid: issues.length === 0,
      issues,
    };
  }

  /**
   * Validate tasks and fix common issues
   * Returns fixed tasks and list of issues found
   */
  static validateAndFixTasks(tasks: PlannedTask[]): { tasks: PlannedTask[]; valid: boolean; issues: string[] } {
    const issues: string[] = [];
    const fixedTasks = [...tasks];

    // Check for duplicate IDs
    const idCounts = new Map<string, number>();
    const idIndices = new Map<string, number[]>();
    for (let i = 0; i < fixedTasks.length; i++) {
      const id = fixedTasks[i].id;
      idCounts.set(id, (idCounts.get(id) || 0) + 1);
      const indices = idIndices.get(id) || [];
      indices.push(i);
      idIndices.set(id, indices);
    }

    for (const [id, count] of idCounts) {
      if (count > 1) {
        issues.push(`Found ${count} duplicate task IDs for "${id}"`);
        // Fix duplicates by appending -2, -3, etc.
        const indices = idIndices.get(id)!;
        for (let i = 1; i < indices.length; i++) {
          const newId = `${id}-${i + 1}`;
          issues.push(`Renamed duplicate "${id}" to "${newId}"`);
          fixedTasks[indices[i]].id = newId;
        }
      }
    }

    // Check for circular dependencies
    const taskMap = new Map(fixedTasks.map(t => [t.id, t]));
    const taskIds = new Set(fixedTasks.map(t => t.id));

    const hasCycle = (taskId: string, path: string[] = [], visited: Set<string> = new Set()): boolean => {
      if (path.includes(taskId)) {
        return true; // Found cycle
      }

      // Skip non-existent tasks (will be reported separately)
      if (!taskIds.has(taskId)) return false;

      const task = taskMap.get(taskId);
      if (!task) return false;

      const newPath = [...path, taskId];
      for (const dep of task.dependencies) {
        if (hasCycle(dep, newPath, visited)) return true;
      }

      return false;
    };

    for (const task of fixedTasks) {
      if (hasCycle(task.id)) {
        issues.push(`Circular dependency detected starting from "${task.id}"`);
        break;
      }
    }

    // Check for missing dependencies
    for (const task of fixedTasks) {
      for (const dep of task.dependencies) {
        if (!taskIds.has(dep)) {
          issues.push(`Task "${task.id}" has missing dependency "${dep}"`);
        }
      }
    }

    return {
      tasks: fixedTasks,
      valid: issues.length === 0,
      issues,
    };
  }
}
