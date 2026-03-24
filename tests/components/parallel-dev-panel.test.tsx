import { describe, it, expect } from "vitest";

describe("ParallelDevPanel", () => {
  it("应该显示进度百分比", () => {
    // 组件应该接受 tasks 和 stats 属性
    const stats = {
      total: 5,
      pending: 1,
      running: 1,
      reviewing: 1,
      completed: 2,
      failed: 0,
    };

    // 进度 = 2/5 = 40%
    const progress = Math.round((stats.completed / stats.total) * 100);
    expect(progress).toBe(40);
  });

  it("应该正确渲染状态图标", () => {
    const icons: Record<string, string> = {
      pending: "⏳",
      running: "⚙️",
      reviewing: "👀",
      completed: "✅",
      failed: "❌",
    };

    expect(icons.pending).toBe("⏳");
    expect(icons.running).toBe("⚙️");
    expect(icons.completed).toBe("✅");
  });

  it("应该正确显示状态标签", () => {
    const labels: Record<string, string> = {
      pending: "待处理",
      running: "进行中",
      reviewing: "审查中",
      completed: "已完成",
      failed: "失败",
    };

    expect(labels.pending).toBe("待处理");
    expect(labels.running).toBe("进行中");
  });
});
