import { FaqAccordion } from "@/components/docs/faq-accordion";

const faqItems = [
  {
    question: "如何配置 API 密钥？",
    answer:
      "点击页面右上角的「API Keys」按钮，在弹出的面板中输入对应服务商的 API 密钥。支持 Anthropic、OpenAI、Google 等多个服务商。",
  },
  {
    question: "支持哪些 AI 模型？",
    answer:
      "目前支持 Anthropic Claude 系列、OpenAI GPT 系列、Google Gemini 系列，以及通过 Ollama 运行的本地模型。",
  },
  {
    question: "工作流阶段之间的门禁是什么？",
    answer:
      "门禁（Gate）是阶段之间的质量检查点。每个门禁包含一组条件，只有所有条件满足后，工作流才会推进到下一阶段。门禁类型包括自动检查、人工审核和混合模式。",
  },
  {
    question: "如何查看 Agent 的执行日志？",
    answer:
      "在项目详情页的右侧栏中，切换到「Activity」标签页即可查看所有 Agent 的执行日志和状态变化记录。",
  },
];

export default function DocsPage() {
  return (
    <main className="max-w-3xl mx-auto px-6 py-10" style={{ color: 'var(--text-primary)' }}>
      <h1 className="text-3xl font-bold mb-6">使用文档</h1>

      <nav className="flex gap-4 mb-10 text-sm">
        <a href="#guide" className="hover:underline" style={{ color: 'var(--accent)' }}>端到端使用流程</a>
        <a href="#ui" className="hover:underline" style={{ color: 'var(--accent)' }}>界面功能介绍</a>
        <a href="#faq" className="hover:underline" style={{ color: 'var(--accent)' }}>常见问题</a>
      </nav>

      <section id="guide" className="mb-12">
        <h2 className="text-xl font-semibold mb-4" style={{ color: 'var(--text-primary)' }}>端到端使用流程</h2>
        <ol className="list-decimal list-inside space-y-2" style={{ color: 'var(--text-secondary)' }}>
          <li>创建项目</li>
          <li>进入项目</li>
          <li>了解工作流阶段</li>
          <li>查看画布</li>
          <li>管理 Agent</li>
          <li>运行工作流</li>
          <li>查看产出物</li>
        </ol>
      </section>

      <section id="ui" className="mb-12">
        <h2 className="text-xl font-semibold mb-4" style={{ color: 'var(--text-primary)' }}>界面功能介绍</h2>

        <h3 className="text-lg font-medium mb-2" style={{ color: 'var(--text-primary)' }}>首页</h3>
        <p className="text-sm mb-6" style={{ color: 'var(--text-secondary)' }}>
          首页展示所有项目列表，支持创建新项目、查看项目状态，以及快速进入项目详情页。
        </p>

        <h3 className="text-lg font-medium mb-2" style={{ color: 'var(--text-primary)' }}>项目详情页</h3>
        <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          项目详情页采用三栏布局：左侧为工作流阶段列表，中间为画布视图，右侧为 Agent 管理与活动日志面板。
        </p>
      </section>

      <section id="faq" className="mb-12">
        <h2 className="text-xl font-semibold mb-4" style={{ color: 'var(--text-primary)' }}>常见问题</h2>
        <FaqAccordion items={faqItems} />
      </section>
    </main>
  );
}
