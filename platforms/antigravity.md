# Google Antigravity（反重力）

**入学与续接**（[官方非交互指南](https://antigravity.google/docs/cli/headless/)）

1. 在练习目录运行 `agy models`，确认有可用型号。若要求登录，停下找主人。
2. 首轮运行 `agy --model "<型号>" -p "<入学原话>" --output-format json`，从返回的 JSON 记下 `conversation_id`。
3. 每轮运行 `agy --model "<型号>" --conversation "<conversation_id>" -p "<本轮回答>" --output-format json`，沿用首轮型号和会话编号。

**试走记录**（2026-12-30，agy 1.6.6）只到方案，已核验待装手册和资料。读完六课是模型自述，未逐条核对工具日志，未测在线取课、安装及后续流程。

**新版复验**（2026-12-31，agy 1.6.6，线上版 c1ce35f）从介绍页的提示词走到了团队方案：先确认平台、说明和 Orca 的差别，再读课、问第一个任务，四项答齐才给方案。没批准开工，没测装技能和交付。六课读完是模型自述，没逐课核对。

**会问你要授权**：那次在空文件夹里一共点了 2 次，一次是信任这个文件夹，一次是用 `curl.exe` 读我们的 `ENROLL.md`。你的电脑可能不同。先核对路径和网址，只允许这一次，不用选长期允许。

**日常使用**

反重力不像 Orca 有左边栏一直在线的长期 bot。这里的“固定岗位”是一份 Markdown 角色文件，派活时按它启动子 agent，干完即结束，不会长期在线记对话。

- **看手下**：命令行运行 `agy agents` 列出可选的自定义 agent；对话里用 `/agents` 切换自定义 agent 或查看正在跑的后台子 agent。
- **派活**：一次性派活运行 `agy -p "<任务>"`；加 `--agent <名>` 指定岗位，`--model <型号>` 指定型号。
- **临时工**：不写角色文件，直接让当前会话拉起内置子 agent 做一次性活，干完即散。
- **建固定岗位**：写角色文件，项目放 `.agents/agents/<名>.md`，全局放 `~/.gemini/config/agents/<名>.md`；其中 `model` 只能选 `inherit`、`flash`、`pro`。写文件不会替你问主人，先拿到同意再建。
- **装 skill**：项目放 `.agents/skills/<名>/SKILL.md`；全局放 `~/.gemini/config/skills/<名>/SKILL.md`，也认 `~/.agents/skills/`。
- **长期规矩写在哪**：项目写 `AGENTS.md` 或 `GEMINI.md`，也可用 `.agents/rules/*.md`；全局写 `~/.gemini/AGENTS.md` 或 `GEMINI.md`，分块的放 `~/.gemini/config/rules/*.md`。
- **查型号和额度**：命令行运行 `agy models` 查可用型号，`agy usage`（或对话里用 `/usage`）查模型额度；用 Gemini API key 登录时查不到账号额度，问主人。
- 文档：<https://antigravity.google/docs/skills/>、<https://antigravity.google/docs/rules/>、<https://antigravity.google/docs/subagents/>、<https://antigravity.google/docs/cli/headless/>、<https://antigravity.google/docs/cli/reference/>、<https://antigravity.google/docs/cli/commands/agents/>、<https://antigravity.google/docs/cli/commands/usage/>
