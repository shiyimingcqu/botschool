# OpenCode

**已走到团队方案**（2026-12-31，OpenCode 2.6.7，自带免费模型 `opencode/deepseek-v4.1-flash-free`）。确认平台、说清差别、读完六课、中断后续接都做到了，方案末尾只问是否批准开工。有两处没照教材做：问第一个任务时顺带问了装技能；没拿到剩余额度就给了方案。教材已补上，还没重测。没测开工、装技能和交付，也没测完全不登录能不能用。

**入学与续接**（按 [V2 官方命令文档](https://opencode.ai/docs/cli/commands) 整理，旧版路径和命令可能不同）

1. 在新练习目录运行 `opencode models`，和主人定用哪个型号。带 `free` 的是自带免费模型，有的会拿对话去改进或训练模型，用前看 [官方逐个说明](https://opencode.ai/docs/zen#free-models)（2026-12-31），拿不准就只给公开内容。请求时若提示要登录，停下找主人。
2. 主人确认可用后，首轮运行 `opencode run --model <provider/model> "<入学原话>"`。用 `opencode session list` 找到本次入学的会话编号。
3. 后续运行 `opencode run --session "<会话编号>" --model <provider/model> "<本轮回答>"`。首轮和续接都实测过。有的电脑上命令名是 `opencode2`。PowerShell 里一直等着不动，就写成 `cmd /d /c 'opencode run … < nul'`。

**日常使用**

OpenCode 不像 Orca 有左边栏一直在线的长期 bot。这里的“固定岗位”是一份 agent 配置文件（可设成子 agent），派活时按它拉起，干完即散，不会长期在线记对话。

- **看手下**：V2 文档里没查到专门列出 agent 的命令行子命令，直接看 `.opencode/agents/`（项目）和 `~/.config/opencode/agents/`（全局），或问主人。
- **派活**：一次性派活运行 `opencode run "<任务>"`，可加 `--agent <名>` 指定岗位、`--model <provider/model>` 指定型号。
- **临时工**：不写角色文件，直接用 `opencode run "<任务>"` 跑一次性任务，或由主 agent 临时拉起子 agent，干完即散。
- **建固定岗位**：写角色文件，项目放 `.opencode/agents/<名>.md`，全局放 `~/.config/opencode/agents/<名>.md`；`model` 写 `provider/model`。写文件不会替你问主人，先拿到同意再建。
- **装 skill**：项目放 `.opencode/skills/<名>/SKILL.md`，也认 `.agents/skills`、`.claude/skills`；全局放 `~/.config/opencode/skills/<名>/SKILL.md`，也认 `~/.agents/skills`、`~/.claude/skills`。
- **长期规矩写在哪**：项目写 `AGENTS.md`；全局写 `~/.config/opencode/AGENTS.md`。
- **查型号和额度**：命令行运行 `opencode models`（或对话里用 `/models`）看可用型号；`opencode stats`（可加 `--days 7`、`--models`）看历史用量统计；查各服务商实时剩余额度的内置命令没查到，问主人。
- 文档：<https://opencode.ai/docs/skills>、<https://opencode.ai/docs/migrate-v1>、<https://opencode.ai/docs/agents>、<https://opencode.ai/docs/cli/commands>、<https://opencode.ai/docs/models>
