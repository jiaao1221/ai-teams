export interface SchedulableTask {
  id: string;
  dependsOn: string[];
  status: "pending" | "running" | "reviewing" | "completed" | "failed";
}

export class TaskScheduler {
  private tasks: Map<string, SchedulableTask>;

  constructor(tasks: SchedulableTask[]) {
    this.tasks = new Map(tasks.map(t => [t.id, { ...t }]));
  }

  getReady(): SchedulableTask[] {
    const completed = new Set(
      Array.from(this.tasks.values()).filter(t => t.status === "completed").map(t => t.id)
    );
    return Array.from(this.tasks.values()).filter(t => {
      if (t.status !== "pending") return false;
      return t.dependsOn.every(d => completed.has(d));
    });
  }

  markStatus(taskId: string, status: SchedulableTask["status"]) {
    const task = this.tasks.get(taskId);
    if (task) task.status = status;
  }

  isComplete(): boolean {
    return Array.from(this.tasks.values()).every(t => t.status === "completed" || t.status === "failed");
  }

  hasFailed(): boolean {
    return Array.from(this.tasks.values()).some(t => t.status === "failed");
  }
}
