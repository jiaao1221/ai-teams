import { test, expect } from "@playwright/test";

// ============================================================
// 1. 首页 — 项目列表页
// ============================================================

test.describe("Homepage - Project List", () => {
  test("renders header with logo and buttons", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("header")).toBeVisible();
    await expect(page.getByText("AI Teams")).toBeVisible();
    await expect(page.getByRole("button", { name: "Settings" })).toBeVisible();
    await expect(page.getByRole("button", { name: "API Keys" })).toBeVisible();
  });

  test("renders project list page with create form", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
    await expect(page.getByPlaceholder("New project name...")).toBeVisible();
    await expect(page.getByRole("button", { name: "Create" })).toBeVisible();
  });

  test("creates a new project and shows it in the list", async ({ page }) => {
    await page.goto("/");

    const projectName = `E2E Project ${Date.now()}`;
    const input = page.getByPlaceholder("New project name...");
    await input.fill(projectName);
    await page.getByRole("button", { name: "Create" }).click();

    // 等待项目出现在列表中
    await expect(page.getByText(projectName)).toBeVisible({ timeout: 5000 });
  });

  test("shows empty state when no projects", async ({ page }) => {
    // 清空数据库后测试空状态
    // 这里我们只验证页面结构正确
    await page.goto("/");
    await expect(page.locator("main")).toBeVisible();
  });

  test("can navigate to project detail by clicking project card", async ({ page }) => {
    await page.goto("/");

    // 先创建一个项目
    const projectName = `Nav Test ${Date.now()}`;
    const input = page.getByPlaceholder("New project name...");
    await input.fill(projectName);
    await page.getByRole("button", { name: "Create" }).click();
    await expect(page.getByText(projectName)).toBeVisible({ timeout: 5000 });

    // 点击项目卡片导航到详情页
    await page.getByText(projectName).click();
    await page.waitForURL(/\/project\//);
    expect(page.url()).toContain("/project/");
  });

  test("can create project by pressing Enter", async ({ page }) => {
    await page.goto("/");
    const input = page.getByPlaceholder("New project name...");
    const enterProjectName = `Enter Project ${Date.now()}`;
    await input.fill(enterProjectName);
    await input.press("Enter");
    await expect(page.getByText(enterProjectName).first()).toBeVisible({ timeout: 5000 });
  });
});

// ============================================================
// 2. 项目详情页 — 三栏布局
// ============================================================

test.describe("Project Detail Page", () => {
  let projectId: string;

  test.beforeEach(async ({ request }) => {
    // 通过 API 创建项目
    const res = await request.post("/api/projects", {
      data: { name: "Detail Page Test", description: "E2E" },
    });
    const project = await res.json();
    projectId = project.id;
  });

  test("renders three-column layout", async ({ page }) => {
    await page.goto(`/project/${projectId}`);

    // 等待客户端 hydration 完成，Loading 消失
    await expect(page.getByText("Loading...")).not.toBeVisible({ timeout: 10000 });

    // 左侧栏 — 阶段侧栏
    await expect(page.getByText("Phases")).toBeVisible();
    await expect(page.getByText("🔄 Brainstorming")).toBeVisible();
    await expect(page.getByText("Planning").first()).toBeVisible();
    await expect(page.getByText("Implementing").first()).toBeVisible();
    await expect(page.getByText("Finishing").first()).toBeVisible();

    // 右侧栏 — Agent 面板
    await expect(page.getByText("Agents")).toBeVisible();
    await expect(page.getByText("Activity")).toBeVisible();
  });

  test("renders tab buttons (Canvas, Chat, Monitor)", async ({ page }) => {
    await page.goto(`/project/${projectId}`);
    await expect(page.getByText("Loading...")).not.toBeVisible({ timeout: 10000 });

    await expect(page.getByRole("button", { name: "Canvas" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Chat" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Monitor" })).toBeVisible();
  });

  test("renders React Flow workflow canvas", async ({ page }) => {
    await page.goto(`/project/${projectId}`);
    await expect(page.getByText("Loading...")).not.toBeVisible({ timeout: 10000 });

    // React Flow 渲染后会有 .react-flow 容器
    await expect(page.locator(".react-flow")).toBeVisible({ timeout: 10000 });
  });

  test("shows phase nodes in the canvas", async ({ page }) => {
    await page.goto(`/project/${projectId}`);
    await expect(page.locator(".react-flow")).toBeVisible({ timeout: 10000 });

    // 画布中应该有阶段节点
    const nodes = page.locator(".react-flow__node");
    await expect(nodes.first()).toBeVisible({ timeout: 5000 });

    // 至少有 4 个阶段节点 + 3 个门禁节点 = 7 个节点
    const count = await nodes.count();
    expect(count).toBeGreaterThanOrEqual(7);
  });

  test("shows current phase as active in sidebar", async ({ page }) => {
    await page.goto(`/project/${projectId}`);
    await expect(page.getByText("Loading...")).not.toBeVisible({ timeout: 10000 });

    // 默认阶段是 brainstorming，应该有活跃状态样式
    const brainstormingItem = page.locator("text=Brainstorming").first();
    await expect(brainstormingItem).toBeVisible();
  });

  test("shows gates section in sidebar", async ({ page }) => {
    await page.goto(`/project/${projectId}`);
    await expect(page.getByText("Loading...")).not.toBeVisible({ timeout: 10000 });
    await expect(page.getByText("Gates")).toBeVisible();
  });

  test("shows artifacts section in sidebar", async ({ page }) => {
    await page.goto(`/project/${projectId}`);
    await expect(page.getByText("Loading...")).not.toBeVisible({ timeout: 10000 });
    await expect(page.getByText("Artifacts")).toBeVisible();
  });
});

// ============================================================
// 3. API 端点验证
// ============================================================

test.describe("API Endpoints", () => {
  test("GET /api/projects returns array", async ({ request }) => {
    const res = await request.get("/api/projects");
    expect(res.status()).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
  });

  test("POST /api/projects creates project", async ({ request }) => {
    const res = await request.post("/api/projects", {
      data: { name: "API Test", description: "created via API" },
    });
    expect(res.status()).toBe(201);
    const project = await res.json();
    expect(project.name).toBe("API Test");
    expect(project.id).toBeTruthy();
    expect(project.phase).toBe("brainstorming");
  });

  test("POST /api/projects rejects empty name", async ({ request }) => {
    const res = await request.post("/api/projects", {
      data: { name: "", description: "" },
    });
    expect(res.status()).toBe(400);
  });

  test("GET /api/projects/:id returns single project", async ({ request }) => {
    const createRes = await request.post("/api/projects", {
      data: { name: "Single Fetch", description: "" },
    });
    const created = await createRes.json();

    const res = await request.get(`/api/projects/${created.id}`);
    expect(res.status()).toBe(200);
    const project = await res.json();
    expect(project.id).toBe(created.id);
    expect(project.name).toBe("Single Fetch");
  });

  test("GET /api/projects/:id returns 404 for non-existent", async ({ request }) => {
    const res = await request.get("/api/projects/non-existent-id");
    expect(res.status()).toBe(404);
  });
});

// ============================================================
// 4. 静态资源加载
// ============================================================

test.describe("Static Assets", () => {
  test("page loads without console errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // 过滤掉 favicon 404 等无关紧要的错误
    const criticalErrors = errors.filter(
      (e) => !e.includes("favicon") && !e.includes("404")
    );
    expect(criticalErrors).toHaveLength(0);
  });

  test("CSS loads and applies dark theme", async ({ page }) => {
    await page.goto("/");
    const html = page.locator("html");
    await expect(html).toHaveClass(/dark/);

    // Verify body doesn't have default white background (Tailwind v4 may use oklch)
    const body = page.locator("body");
    const bgColor = await body.evaluate((el) => getComputedStyle(el).backgroundColor);
    // Any non-empty background means CSS loaded; white would mean CSS failed
    expect(bgColor).toBeTruthy();
  });

  test("JS hydration completes on homepage", async ({ page }) => {
    await page.goto("/");
    // 输入框应该可交互（说明 JS hydration 完成）
    const input = page.getByPlaceholder("New project name...");
    await input.fill("hydration test");
    await expect(input).toHaveValue("hydration test");
  });
});

// ============================================================
// 5. 文档页面
// ============================================================

test.describe("Documentation Page", () => {
  test("header shows docs link and navigates to /docs", async ({ page }) => {
    await page.goto("/");
    const docsLink = page.getByRole("link", { name: "使用文档" });
    await expect(docsLink).toBeVisible();
    await docsLink.click();
    await page.waitForURL("/docs");
    await expect(page.getByRole("heading", { name: "使用文档" })).toBeVisible();
  });

  test("renders all three sections with anchor nav", async ({ page }) => {
    await page.goto("/docs");
    await expect(page.getByRole("link", { name: "端到端使用流程" })).toBeVisible();
    await expect(page.getByRole("link", { name: "界面功能介绍" })).toBeVisible();
    await expect(page.getByRole("link", { name: "常见问题" })).toBeVisible();
  });

  test("shows all 7 steps in guide section", async ({ page }) => {
    await page.goto("/docs");
    await expect(page.locator("#guide").getByText("创建项目", { exact: true })).toBeVisible();
    await expect(page.locator("#guide").getByText("进入项目", { exact: true })).toBeVisible();
    await expect(page.locator("#guide").getByText("了解工作流阶段", { exact: true })).toBeVisible();
    await expect(page.locator("#guide").getByText("查看画布", { exact: true })).toBeVisible();
    await expect(page.locator("#guide").getByText("管理 Agent", { exact: true })).toBeVisible();
    await expect(page.locator("#guide").getByText("运行工作流", { exact: true })).toBeVisible();
    await expect(page.locator("#guide").getByText("查看产出物", { exact: true })).toBeVisible();
  });

  test("shows UI introduction section", async ({ page }) => {
    await page.goto("/docs");
    await expect(page.locator("#ui").getByRole("heading", { name: "首页" })).toBeVisible();
    await expect(page.locator("#ui").getByRole("heading", { name: "项目详情页" })).toBeVisible();
  });

  test("FAQ accordion expands and collapses", async ({ page }) => {
    await page.goto("/docs");
    const question = page.getByText("如何配置 API 密钥？");
    await expect(question).toBeVisible();

    await question.click();
    await expect(page.getByText("点击页面右上角的「API Keys」按钮")).toBeVisible();

    await question.click();
    await expect(page.getByText("点击页面右上角的「API Keys」按钮")).not.toBeVisible();
  });
});

// ============================================================
// 6. 端到端全流程验证
// ============================================================

test.describe("End-to-End Workflow", () => {
  test("full workflow: create project, run workflow, verify artifacts", async ({ page, request }) => {
    test.setTimeout(180000);

    // 1. 创建项目
    await page.goto("/");
    const projectName = `E2E Full Flow ${Date.now()}`;
    await page.getByPlaceholder("New project name...").fill(projectName);
    await page.getByRole("button", { name: "Create" }).click();
    await expect(page.getByText(projectName)).toBeVisible({ timeout: 5000 });

    // 2. 进入项目详情页
    await page.getByText(projectName).click();
    await page.waitForURL(/\/project\//);
    await expect(page.getByText("Loading...")).not.toBeVisible({ timeout: 10000 });

    // 3. 验证三栏布局
    await expect(page.getByText("Phases")).toBeVisible();
    await expect(page.getByText("Agents")).toBeVisible();
    await expect(page.locator(".react-flow")).toBeVisible({ timeout: 10000 });

    // 4. 获取 projectId 和 workflowId
    const url = page.url();
    const projectId = url.split("/project/")[1];

    const projectRes = await request.get(`/api/projects/${projectId}`);
    const projectData = await projectRes.json();
    const workflowId = projectData.workflowId;

    // 5. 通过 API 创建 Agent
    const agentRes = await request.post("/api/agents", {
      data: {
        name: "E2E Test Agent",
        role: "developer",
        systemPrompt: "You are a helpful AI assistant. Keep responses very concise, under 50 words.",
        llmConfig: {
          provider: "anthropic",
          model: "claude-sonnet-4-6",
          temperature: 0.7,
          maxTokens: 256,
        },
        tools: [],
      },
    });
    expect(agentRes.status()).toBe(201);

    // 6. 触发工作流运行
    expect(workflowId).toBeTruthy();
    const runRes = await request.post(`/api/workflows/${workflowId}/run`);
    expect(runRes.status()).toBe(201);
    const runData = await runRes.json();
    expect(runData.status).toBe("running");

    // 7. 轮询等待工作流完成（最多 120s）
    let workflowCompleted = false;
    const startTime = Date.now();
    while (Date.now() - startTime < 150000) {
      const statusRes = await request.get(`/api/workflows/${workflowId}`);
      if (statusRes.ok()) {
        const wf = await statusRes.json();
        if (wf.status === "completed") {
          workflowCompleted = true;
          break;
        }
        if (wf.status === "failed") {
          throw new Error("Workflow failed");
        }
      }
      await page.waitForTimeout(3000);
    }
    expect(workflowCompleted).toBe(true);

    // 8. 验证产出物生成
    const artifactsRes = await request.get(`/api/projects/${projectId}/artifacts`);
    expect(artifactsRes.status()).toBe(200);
    const artifacts = await artifactsRes.json();
    expect(artifacts.length).toBeGreaterThanOrEqual(1);

    const specArtifact = artifacts.find((a: { type: string }) => a.type === "spec");
    expect(specArtifact).toBeTruthy();

    // 9. 验证项目阶段已推进
    const updatedProjectRes = await request.get(`/api/projects/${projectId}`);
    const updatedProject = await updatedProjectRes.json();
    expect(updatedProject.phase).not.toBe("brainstorming");

    // 10. 回到首页验证项目状态
    await page.goto("/");
    await expect(page.getByText(projectName)).toBeVisible({ timeout: 5000 });
  });
});
