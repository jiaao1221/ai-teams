import { describe, it, expect } from "vitest";
import { TaskScheduler, SchedulableTask } from "@/lib/orchestrator/scheduler";

describe("TaskScheduler", () => {
  it("returns tasks with no dependencies as ready", () => {
    const tasks: SchedulableTask[] = [
      { id: "t1", dependsOn: [], status: "pending" },
      { id: "t2", dependsOn: ["t1"], status: "pending" },
    ];
    const scheduler = new TaskScheduler(tasks);
    const ready = scheduler.getReady();
    expect(ready).toHaveLength(1);
    expect(ready[0].id).toBe("t1");
  });

  it("releases downstream tasks when dependency completes", () => {
    const tasks: SchedulableTask[] = [
      { id: "t1", dependsOn: [], status: "completed" },
      { id: "t2", dependsOn: ["t1"], status: "pending" },
      { id: "t3", dependsOn: ["t1", "t2"], status: "pending" },
    ];
    const scheduler = new TaskScheduler(tasks);
    const ready = scheduler.getReady();
    expect(ready).toHaveLength(1);
    expect(ready[0].id).toBe("t2");
  });

  it("returns empty when all tasks completed", () => {
    const tasks: SchedulableTask[] = [
      { id: "t1", dependsOn: [], status: "completed" },
    ];
    const scheduler = new TaskScheduler(tasks);
    expect(scheduler.getReady()).toHaveLength(0);
  });

  it("detects if all tasks are done", () => {
    const tasks: SchedulableTask[] = [
      { id: "t1", dependsOn: [], status: "completed" },
      { id: "t2", dependsOn: ["t1"], status: "completed" },
    ];
    const scheduler = new TaskScheduler(tasks);
    expect(scheduler.isComplete()).toBe(true);
  });

  it("marks task status", () => {
    const tasks: SchedulableTask[] = [
      { id: "t1", dependsOn: [], status: "pending" },
    ];
    const scheduler = new TaskScheduler(tasks);
    scheduler.markStatus("t1", "running");
    expect(scheduler.getReady()).toHaveLength(0);
  });
});
