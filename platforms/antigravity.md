# Google Antigravity（反重力）

路径和命令来自官方文档（2026-12-30 查），还没有真的走过入学。

反重力不像 Orca 有左边栏一直在线的长期 bot。这里的“固定岗位”是一份 Markdown 角色文件，派活时按它启动子 agent，干完即结束，不会长期在线记对话。

- **看手下**：命令行运行 `agy agents` 列出可选的自定义 agent；对话里用 `/agents` 切换自定义 agent 或查看正在跑的后台子 agent。
- **派活**：一次性派活运行 `agy -p "<任务>"`；加 `--agent <名>` 指定岗位，`--model <型号>` 指定型号。
- **临时工**：不写角色文件，直接让当前会话拉起内置子 agent 做一次性活，干完即散。
- **建固定岗位**：写角色文件，项目放 `.agents/agents/<名>.md`，全局放 `~/.gemini/config/agents/<名>.md`；其中 `model` 只能选 `inherit`、`flash`、`pro`。写文件不会替你问主人，先拿到同意再建。
- **装 skill**：项目放 `.agents/skills/<名>/SKILL.md`；全局放 `~/.gemini/config/skills/<名>/SKILL.md`，也认 `~/.agents/skills/`。
- **长期规矩写在哪**：项目写 `AGENTS.md` 或 `GEMINI.md`，也可用 `.agents/rules/*.md`；全局写 `~/.gemini/AGENTS.md` 或 `GEMINI.md`，分块的放 `~/.gemini/config/rules/*.md`。
- **查型号和额度**：命令行运行 `agy models` 查可用型号，`agy usage`（或对话里用 `/usage`）查模型额度；用 Gemini API key 登录时查不到账号额度，问主人。
- 文档：<https://antigravity.google/docs/skills/>、<https://antigravity.google/docs/rules/>、<https://antigravity.google/docs/subagents/>、<https://antigravity.google/docs/cli/headless/>、<https://antigravity.google/docs/cli/reference/>、<https://antigravity.google/docs/cli/commands/agents/>、<https://antigravity.google/docs/cli/commands/usage/>
