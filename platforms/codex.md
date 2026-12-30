# OpenAI Codex CLI

路径和命令来自官方文档（2026-12-30 查），还没有真的走过入学。

Codex CLI 不像 Orca 有左边栏一直在线的长期 bot。这里的“固定岗位”是一份 `.toml` 角色配置，派活时按它拉起子 agent，做完即结束，不会长期在线记对话。

- **看手下**：对话里用 `/subagents` 查看和切换正在跑的子 agent；已建的固定岗位看 `~/.codex/agents/`（个人）和 `.codex/agents/`（项目）。
- **派活**：一次性派活运行 `codex exec "<任务>"`，最终答复打到 stdout；加 `-m <型号>` 可指定模型。对话里也可以直接让它派给指定子 agent。
- **临时工**：在对话里直接让它并行拉起子 agent 处理某件事，不用先写配置文件，干完即散。
- **建固定岗位**：写角色文件，个人放 `~/.codex/agents/<名>.toml`，项目放 `.codex/agents/<名>.toml`，里面可写 `model`。写文件不会替你问主人，先拿到同意再建。
- **装 skill**：全局放 `~/.agents/skills/<名>/SKILL.md`，项目放 `.agents/skills/<名>/SKILL.md`。
- **长期规矩写在哪**：全局写 `~/.codex/AGENTS.md`，项目写仓库根目录或子目录的 `AGENTS.md`。
- **查型号和额度**：对话里用 `/model` 看和切可用型号（及思考强度），`/status` 看当前会话配置和 token 用量；命令行查整个账号剩余额度的命令没查到。装了 Orca 的，可以用 `orca account list --json` 看，见 `orca.md`；没装就问主人。
- 文档：<https://learn.chatgpt.com/docs/customization/overview>、<https://learn.chatgpt.com/docs/agent-configuration/subagents>、<https://learn.chatgpt.com/docs/non-interactive-mode>、<https://learn.chatgpt.com/docs/cli/slash-commands>、<https://learn.chatgpt.com/docs/models>
