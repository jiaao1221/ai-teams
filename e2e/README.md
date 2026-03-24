# E2E 测试说明

本目录包含 AI Teams 项目的端到端 (E2E) 测试，使用 Playwright 框架编写。

## 测试文件结构

```
e2e/
├── app.spec.ts                 # 基础功能测试
├── workflow-interactions.spec.ts  # 工作流交互测试
├── gate-approval.spec.ts       # 门禁审批流程测试
├── user-journey.spec.ts        # 完整用户旅程测试
└── README.md                   # 本文档
```

## 测试覆盖范围

### 1. app.spec.ts - 基础功能
- **首页** - 项目列表、创建项目、导航
- **项目详情页** - 三栏布局、画布渲染、阶段显示
- **API 端点** - 基础 CRUD 操作
- **静态资源** - CSS/JS 加载、hydration
- **文档页面** - 导航、FAQ 折叠

### 2. workflow-interactions.spec.ts - 工作流交互
- **标签页切换** - Canvas/Chat/Artifacts/Monitor
- **头脑风暴聊天** - 发送消息、生成文档、强制就绪
- **门禁审批流程** - 审批弹窗操作
- **工作流控制** - 启动/停止工作流
- **产出物查看** - 列表展示、内容预览
- **阶段侧边栏** - 阶段显示、门禁显示
- **Agent 面板** - Agents/Activity 区域
- **响应式布局** - 不同屏幕尺寸适配
- **错误处理** - 网络错误、空输入验证
- **键盘导航** - Tab 切换、Enter 发送

### 3. gate-approval.spec.ts - 门禁审批
- **模态框 UI** - 标题、标签页、按钮
- **产出物预览** - Markdown、HTML、代码显示
- **评估结果** - 结构验证、质量评分、测试结果
- **审批操作** - 批准/拒绝、反馈输入
- **模态框交互** - 关闭、切换标签、忙状态
- **状态指示器** - 等待/通过/失败状态

### 4. user-journey.spec.ts - 完整用户旅程
- **完整流程** - 创建项目 → 头脑风暴 → 门禁审批 → 完成
- **并行测试** - 多用户同时操作
- **文档导航** - 使用文档各章节
- **快速开始** - 按指南一步步操作
- **边界情况** - 页面刷新恢复、快速切换、防止重复提交

## 运行测试

### 前提条件
1. 安装依赖：`npm install`
2. 安装 Playwright 浏览器：`npx playwright install chromium`
3. 构建项目：`npm run build`

### 运行方式

```bash
# 运行所有 E2E 测试
npm run test:e2e

# 运行特定测试文件
npx playwright test e2e/app.spec.ts

# 以 UI 模式运行（可查看浏览器界面）
npm run test:e2e:ui

# 运行特定测试用例
npx playwright test -g "creates a new project"

# 调试模式
npx playwright test --debug
```

### 配置说明

`playwright.config.ts` 配置：
- **baseURL**: `http://localhost:3000`
- **timeout**: 60 秒
- **headless**: true (CI 环境)
- **screenshot**: 失败时自动截图
- **video**: 失败时保留视频
- **trace**: 失败时保留追踪日志

## 测试数据管理

测试使用独立的数据库文件，不会影响生产数据：
- 测试项目使用 `Date.now()` 生成唯一名称
- 每个测试在 `beforeEach` 中创建独立的项目
- 测试完成后不清理数据（便于调试）

## 编写新测试

### 基本结构

```typescript
import { test, expect } from "@playwright/test";

test.describe("Feature Name", () => {
  test("should do something", async ({ page, request }) => {
    // 使用 page 进行 UI 操作
    await page.goto("/");
    await page.getByRole("button", { name: "Click me" }).click();

    // 使用 request 进行 API 调用
    const res = await request.post("/api/projects", {
      data: { name: "Test", description: "" },
    });
    expect(res.status()).toBe(201);
  });
});
```

### 常用 Locator

```typescript
// 通过角色定位
page.getByRole("button", { name: "运行工作流" })
page.getByRole("textbox", { name: "Project name" })

// 通过文本定位
page.getByText("需求对话")
page.getByPlaceholder("描述你的需求...")

// 通过 CSS 定位
page.locator(".react-flow")
page.locator("[data-testid='artifact-list']")

// 链式定位
page.locator("button").filter({ hasText: "Approve" })
```

### 常用断言

```typescript
// 可见性
await expect(page.getByText("Loading...")).not.toBeVisible();
await expect(page.locator(".react-flow")).toBeVisible();

// 内容
await expect(page.getByText("Project Name")).toBeVisible();
await expect(input).toHaveValue("typed text");

// 状态
await expect(button).toBeEnabled();
await expect(button).toBeDisabled();
await expect(checkbox).toBeChecked();

// 数量
expect(await page.locator(".node").count()).toBeGreaterThan(5);
```

## 调试技巧

1. **使用 UI 模式**：`npx playwright test --ui`
2. **查看截图**：`test-results/` 目录中的 `screenshots/`
3. **查看视频**：`test-results/` 目录中的 `videos/`
4. **查看追踪**：`npx playwright show-trace test-results/trace.zip`
5. **添加断点**：在测试中使用 `await page.pause()`

## CI 集成

在 CI 环境中运行：

```bash
# 启动后台服务器并运行测试
npm run build
npm start &
sleep 5
npm run test:e2e
```

或使用 `webServer` 配置（已添加到 playwright.config.ts）：

```typescript
webServer: {
  command: 'npm start',
  url: 'http://localhost:3000',
  reuseExistingServer: !process.env.CI,
}
```
