# pstack（Cindy 适配版）

将前 React 核心团队成员、现 xAI / Cursor 工程师 **Lauren Tan（[`@poteto`](https://x.com/poteto)）** 开源的 [`cursor/plugins/pstack`](https://github.com/cursor/plugins/tree/main/pstack)（MIT 协议）完整适配到 Cindy，**开箱即用，免 Token 自动同步官方最新文档更新**。

> *「欲速则深。pstack 的目标不是让 AI 写更多行代码，而是写更少、更稳、经得起验证的高质量代码。」*

---

## 30 秒快速上手

装完插件后**不需要任何配置**，直接在任意工程任务的聊天框里使用下面两个斜杠命令即可：

### 1. `/poteto-mode` — 严谨工程模式（核心主入口）

当你准备认真修 Bug、做新功能、重构、排查性能或推进 PR 时，在消息开头加上 `/poteto-mode`，说清**目标**和**怎么算做完**，AI 会自动匹配最合适的工程剧本、按需调用技能与工程原则，并在交差前用真实运行结果验证。

**直接照抄就能用的提问示例：**

- **修 Bug**
  > `/poteto-mode` 修复登录态刷新偶发 401 的问题。先复现并定位根因，补一个先失败再通过的回归测试，验证通过后给我看复现前后输出。
- **做新功能**
  > `/poteto-mode` 给设置页加一个「导出配置为 JSON」按钮，先理清数据结构和边界，最小改动实现并实跑验证。
- **代码重构 / 清理**
  > `/poteto-mode` 重构 `src/sync/` 里的重复状态判断，保持外部行为完全不变，跑完现有单测并把冗余注释清理干净。
- **方案纠结 / 架构评审**
  > `/poteto-mode` 我们要在 SQLite 和本地 JSON 文件之间选一个存缓存，请用 interrogate 对抗评审给出利弊和结论。
- **多方案对比竞速**
  > `/poteto-mode` 用 arena 同时做两版列表虚拟滚动方案，对比性能与代码复杂度后选出更优解。

### 2. `/pstack-help` — 新手向导与技能挑选

不知道当前任务该用哪个剧本、想了解某个原则怎么用、或者想知道怎么省 Token？直接问：

- `/pstack-help 我想排查一个偶发卡顿，该怎么开口？`
- `/pstack-help pstack 里有哪些适合做代码审查的技能？`
- `/pstack-help 怎么降低多代理评审的 Token 消耗？`

---

## 内置能力一览

为了不污染你的斜杠菜单、也不白占上下文，插件只暴露 **2 个斜杠命令**，其余全部按需加载：

| 类别 | 数量 | 代表内容 |
| --- | --- | --- |
| **工程剧本（Playbooks）** | 22+ | `bug-fix`、`feature`、`refactoring`、`perf-issue`、`investigation`、`shipping`、`babysit`、`prototype`、`autonomous-run`、`worktree-cleanup`、`opening-a-pr` 等 |
| **工作流技能（Skills）** | 33+ | `architect`（架构设计）、`arena`（多方案竞速）、`swarm`（并行拆活）、`interrogate`（对抗拷问）、`tdd`、`unslop`（去 AI 味）、`no-comments`、`how` / `why`（源码与历史溯源）、`statechart`、`show-me-your-work` 等 |
| **工程原则（Principles）** | 24+ | `laziness-protocol`（最小改动/优先删代码）、`attack-the-premise`（反复失败时质疑前提）、`prove-it-works`（用真实运行证据说话）、`subtract-before-you-add` 等 |
| **子代理角色 & 实战指南** | 2 + 10 | `poteto-agent`、`comment-sicko`（专杀废话注释），以及 10 篇官方实战指南 |

> **提示**：你也可以不用背任何名字，直接用 `/poteto-mode` 描述需求，AI 会自己挑选合适的剧本和技能。

---

## 可选设置：分角色配模型与省流控制

打开本插件详情页的 **「设置」**：

- **推理预算（Reasoning Budget）**：支持 `高预算 (xhigh)` / `中预算 (high)` / `省流 (medium)` 三档切换。
- **角色模型（Role Models）**：可调用 Cindy 原生模型选择器，分别给「编码子代理」「评审与写作」「并发与验证」「Arena 竞速席位」「Arena 交叉裁判池」「Interrogate 评审团」指定不同模型（支持智能路由、推理强度、Fast 模式与远程设备）。
- **不配也能直接用**：所有角色默认「跟随当前任务」，不配置完全不影响使用。

---

## 自动同步官方更新（免 Token、仅纯文本）

- **离线可用**：插件内已打包完整离线文档快照，断网也能直接用。
- **自动跟进上游**：每 6 小时自动（或在设置页点击 **「立即检查更新」**）免 Token 只读检查官方 [`cursor/plugins/pstack`](https://github.com/cursor/plugins/tree/main/pstack) 的最新版本，仅增量拉取改动的纯文本 `.md` 文档并缓存到插件私有目录。
- **安全边界清晰**：仅访问公开只读域名 `raw.githubusercontent.com` 与 `api.github.com`，**绝不下载或执行任何远程脚本**；断网或偶发限流时自动回退本地缓存，不影响正常使用。

---

## 致谢与许可

- 原作与版权归属：Lauren Tan（[`@poteto`](https://x.com/poteto)）— [`cursor/plugins/pstack`](https://github.com/cursor/plugins/tree/main/pstack)（MIT License）
- Cindy 适配版源码：[`zqchris/cindy-pstack`](https://github.com/zqchris/cindy-pstack)（MIT License）
