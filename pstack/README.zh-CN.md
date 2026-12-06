# pstack（Cindy 适配版）

将 Lauren Tan（[`@poteto`](https://x.com/poteto)）开源的 [`cursor/plugins/pstack`](https://github.com/cursor/plugins/tree/main/pstack)（MIT 协议）原生适配到 Cindy，开箱即用，并免 Token 自动同步官方最新文档更新。

> *「欲速则深。pstack 帮你写更少、但质量更高的代码。」*

## 开箱即用

1. **用 `/poteto-mode` 开启严谨工程任务**：直接说清目标和验收标准，`/poteto-mode` 会读取最新指令、匹配对应剧本，按需加载工作流技能和工程原则并完成验证。
2. **不确定该用哪个技能？** 输入 `/pstack-help` 提问即可。
3. **可选配分角色模型**：在本插件详情页的「设置」区，可直接调用 Cindy 原生模型选择器为编码、评审、并发、Arena 竞速等角色指定模型（支持智能路由、推理强度、Fast 模式与远程设备）；不配则自动跟随当前任务模型。

## 自动同步官方更新（免 Token、仅同步 Markdown）

- 插件内置完整离线快照，装完断网即可使用。
- 每 6 小时自动（或在设置页点击「立即检查更新」）免 Token 只读检查官方 `cursor/plugins/pstack` 的最新版本，增量拉取变动的纯文本 `.md` 文档并缓存到插件私有目录。
- **不下载、不执行任何远程脚本**；断网或偶发限流时静默回退本地缓存，不打断正常使用。
