# OpenCode

路径和命令来自官方文档（2026-12-30 查），还没有真的走过入学。以下按 V2 文档整理，旧版（V1）路径和命令可能不同。

OpenCode 不像 Orca 有左边栏一直在线的长期 bot。这里的“固定岗位”是一份 agent 配置文件（可设成子 agent），派活时按它拉起，干完即散，不会长期在线记对话。

- **看手下**：V2 文档里没查到专门列出 agent 的命令行子命令，直接看 `.opencode/agents/`（项目）和 `~/.config/opencode/agents/`（全局），或问主人。
- **派活**：一次性派活运行 `opencode run "<任务>"`，可加 `--agent <名>` 指定岗位、`--model <provider/model>` 指定型号。
- **临时工**：不写角色文件，直接用 `opencode run "<任务>"` 跑一次性任务，或由主 agent 临时拉起子 agent，干完即散。
- **建固定岗位**：写角色文件，项目放 `.opencode/agents/<名>.md`，全局放 `~/.config/opencode/agents/<名>.md`；`model` 写 `provider/model`。写文件不会替你问主人，先拿到同意再建。
- **装 skill**：项目放 `.opencode/skills/<名>/SKILL.md`，也认 `.agents/skills`、`.claude/skills`；全局放 `~/.config/opencode/skills/<名>/SKILL.md`，也认 `~/.agents/skills`、`~/.claude/skills`。
- **长期规矩写在哪**：项目写 `AGENTS.md`；全局写 `~/.config/opencode/AGENTS.md`。
- **查型号和额度**：命令行运行 `opencode models`（或对话里用 `/models`）看可用型号；`opencode stats`（可加 `--days 7`、`--models`）看历史用量统计；查各服务商实时剩余额度的内置命令没查到，问主人。
- 文档：<https://opencode.ai/docs/skills>、<https://opencode.ai/docs/migrate-v1>、<https://opencode.ai/docs/agents>、<https://opencode.ai/docs/cli/commands>、<https://opencode.ai/docs/models>
