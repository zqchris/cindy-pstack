# pstack（Cindy 蒸馏版）

蒸馏自 Lauren Tan（[`@poteto`](https://x.com/poteto)）开源的 [`cursor/plugins/pstack`](https://github.com/cursor/plugins/tree/main/pstack)（MIT 协议），通过自动化流水线持续与上游保持同步。

> *「欲速则深。pstack 帮你写更少、但质量更高的代码。」*

## 使用方式

1. **用 `/poteto-mode` 开启严谨工程任务**：直接说清目标和验收标准，`/poteto-mode` 会自动匹配剧本，并通过 Cindy 手册按需加载对应技能与工程原则。
2. **不确定该用哪个技能？** 输入 `/pstack-help` 提问即可。
3. **可选配分角色模型**：在本插件详情页的「设置」区，可直接调用 Cindy 原生模型选择器为编码、评审、并发、Arena 竞速等角色指定模型（支持智能路由、推理强度、Fast 模式与远程设备）；不配则自动跟随当前任务模型。

## 内含内容

- **2 个内置斜杠技能**：`/poteto-mode`（附带 `worker.md` 以及可执行脚本 `worktree-audit.sh`、`log.sh`）与 `/pstack-help`。
- **5 组按需披露手册（不占上下文、不污染斜杠菜单）**：
  - `cindy-runtime`：Cursor → Cindy 原语映射表（子代理、`cindy-github` PR 卡、`cindy_scheduler`、`cindy_browser`、模拟器等）
  - `playbooks`：22+ 工程剧本（`bug-fix`、`feature`、`refactoring`、`perf-issue`、`shipping`、`babysit`、`autonomous-run` 等）
  - `skills`：30+ 工作流技能（`architect`、`arena`、`swarm`、`interrogate`、`how`、`why`、`tdd`、`unslop`、`statechart`、`show-me-your-work` 等）
  - `principles`：24 条核心工程原则（`laziness-protocol`、`attack-the-premise`、`prove-it-works` 等）
  - `guide`：10 篇官方 pstack 实战指南
- **零额外高危权限**：不申请网络、文件或 Node 进程权限，上游同步发版后 Cindy 可后台静默自动更新。
