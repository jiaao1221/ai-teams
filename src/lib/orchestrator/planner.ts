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
    // Try JSON format first
    try {
      const parsed = JSON.parse(planningOutput);
      if (parsed.tasks && Array.isArray(parsed.tasks)) {
        this.validateTasks(parsed.tasks);
        return { tasks: parsed.tasks };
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
      const testFile =
        lines.find((l) => l.startsWith("- Test File:"))?.replace("- Test File:", "").trim() || "";
      const implFile =
        lines.find((l) => l.startsWith("- Implementation File:"))?.replace("- Implementation File:", "").trim() ||
        lines.find((l) => l.startsWith("- Impl File:"))?.replace("- Impl File:", "").trim() ||
        "";

      const depLine = lines.find((l) => l.startsWith("- Dependencies:"));
      let dependencies: string[] = [];
      if (depLine) {
        const depStr = depLine.replace("- Dependencies:", "").trim();
        if (depStr && depStr !== "[]") {
          dependencies = depStr
            .replace(/[\[\]]/g, "")
            .split(",")
            .map((d) => d.trim())
            .filter((d) => d);
        }
      }

      tasks.push({
        id: `task-${i + 1}`,
        name,
        description,
        testFile,
        implFile,
        dependencies: dependencies.map((d) => d.replace(/^Task\s+/, "task-")),
      });
    }

    this.validateTasks(tasks);
    return { tasks };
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
}
