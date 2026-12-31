# OpenAI Codex CLI

当前会话已能交互，就在这里继续入学，不另开 CLI，也不因独立 CLI 未登录而暂停。能对话不代表能联网或写文件。在线读课需要允许访问 GitHub 仓库和原文，备课需要读取教材并在自己的练习目录创建、写入 `待装/`。按提示逐项核准必要访问，保留沙箱和审批。被拒就先报告缺少的权限和资料，可请主人提供本地教材。见 [OpenAI 审批与安全说明](https://learn.chatgpt.com/docs/agent-approvals-security)。

**仅在另起独立 CLI 时检查登录并按以下步骤续接**（[官方非交互指南](https://learn.chatgpt.com/docs/non-interactive-mode)）

1. 在自己的练习目录运行 `codex login status`，未登录只暂停这条独立流程，请主人自行登录。首轮运行 `codex exec --json "<入学原话>"`，记下 `thread.started` 里的 `thread_id`。
2. 后续运行 `codex exec resume "<thread_id>" "<本轮回答>"`。仅在自己信任的非 Git 练习目录，可在首轮的 `exec` 和后续的 `resume` 后分别加 `--skip-git-repo-check`。它只跳过仓库检查。
3. 非交互读课若报 `approval request failed`，先停下。经主人明确授权，可由主人把允许提供的教材和本轮指令通过标准输入送给 `codex exec resume "<thread_id>" -`。

**试走记录**（2026-12-30，CLI 0.178.0）

- **非交互试走**：读课审批失败后，人工在同一会话补入教材，并按回答复制待装资料、填写手册。试走到提交方案为止，未验证自主准备待装、在线取课或安装及后续流程。
- **交互补测**：只确认打开了 GitHub 上的入学入口 `ENROLL.md`。看到额度余量提醒后，测试人员中止了本次补测。未证实读完六课，也未进入练习或提交方案。
- **后续交互试走**：自行走到草案。自动审批拒绝了教材下载和目录写入，原文没读全却报学完，两个技能没备齐。四项没问齐就建议三人小队，把额度答案和批准捆在一起，草案缺逐岗模型和技能。未验证交付。

**日常使用**

Codex CLI 不像 Orca 有左边栏一直在线的长期 bot。这里的“固定岗位”是一份 `.toml` 角色配置，派活时按它拉起子 agent，做完即结束，不会长期在线记对话。

- **看手下**：对话里用 `/subagents` 查看和切换正在跑的子 agent；已建的固定岗位看 `~/.codex/agents/`（个人）和 `.codex/agents/`（项目）。
- **派活**：一次性派活运行 `codex exec "<任务>"`，最终答复打到 stdout；加 `-m <型号>` 可指定模型。对话里也可以直接让它派给指定子 agent。
- **临时工**：在对话里直接让它并行拉起子 agent 处理某件事，不用先写配置文件，干完即散。
- **建固定岗位**：写角色文件，个人放 `~/.codex/agents/<名>.toml`，项目放 `.codex/agents/<名>.toml`，里面可写 `model`。写文件不会替你问主人，先拿到同意再建。
- **装 skill**：全局放 `~/.agents/skills/<名>/SKILL.md`，项目放 `.agents/skills/<名>/SKILL.md`。
- **长期规矩写在哪**：全局写 `~/.codex/AGENTS.md`，项目写仓库根目录或子目录的 `AGENTS.md`。
- **查型号和额度**：对话里用 `/model` 看和切可用型号（及思考强度），`/status` 看当前会话配置和 token 用量；命令行查整个账号剩余额度的命令没查到。装了 Orca 的，可以用 `orca account list --json` 看，见 `orca.md`；没装就问主人。
- 文档：<https://learn.chatgpt.com/docs/customization/overview>、<https://learn.chatgpt.com/docs/agent-configuration/subagents>、<https://learn.chatgpt.com/docs/non-interactive-mode>、<https://learn.chatgpt.com/docs/cli/slash-commands>、<https://learn.chatgpt.com/docs/models>
