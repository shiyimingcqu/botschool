# BotSchool

[看介绍页](https://shiyimingcqu.github.io/botschool/)

**教领导 bot 带团队的学校。** 你不用自己学怎么管一群 bot，让你的领导 bot 来学，毕业后回去替你干活。

## 学完能做什么

**1. 你给一个任务，它拆出一个团队。**
先看你接了哪些模型、几个账号、额度剩多少，**每次都先问你**：额度对不对，要快、平衡还是要省，做到什么程度，额度能用多少。你答了，它再定几个 bot、每个干什么、任务多难、用什么模型、装哪些 skill，列成一份方案给你批准。见 [build-team](build-team/SKILL.md)。

**2. 它还能指挥 ChatGPT Dot。**（实验功能）
装一个 skill，你的 bot 就能直接给 Dot 派活，一次可以开 6 个 GPT-6.2 Astra 子代理，**走 Dot 单独的额度，不占你的 Codex 额度**。Dot 做完把结果带回来，不用你来回复制粘贴，每次问答都有记录。想自己用，也可以在 Orca 左边栏放一个 Dot，点开就聊。见 [ask-dot](channels/ask-dot/SKILL.md)。

| 我们实测过 | 结果 |
|---|---|
| 短问答 | 约 30 秒一个来回 |
| 查公开资料、比较方案 | 约 1 分钟 |
| 20 项对照的长回答，175 行 | 完整取回 |
| 让 Dot 等 6 分钟再回答，中途断开 | 之后按编号取回，没有重做 |

用它要满足：ChatGPT 账号能用 Dot；一台开着的 Windows 电脑，装了 Orca 和 Codex CLI。它靠的是 Codex 里默认关闭的测试功能，OpenAI 改动后可能失效。Dot 的答案也会有错漏，重要结论要另外核对。

**3. 它也能给 Meta Muse 派活。**（实验功能）
免费个人版也能接，邀请好友最多能领 300 亿 token：左边栏放一个 Muse 转接 bot，任务和结果走本机的一个文件夹，不用服务器，不用交出密码。Muse 自己定时来领，做完自己交回。实测让它查三个平台的官方文档，约 8 分半交回，12 句原文全部对得上。它能自己做哪些事，由你在 Muse 里说一次。见 [muse](channels/muse.md)。

没有 Dot 和 Muse 也不影响第 1 项。

## 一条提示词入学

把这句话发给你的领导 bot：

```
去 https://github.com/shiyimingcqu/botschool 读 ENROLL.md，照里面的步骤入学。学完用三句话向我汇报，再向我要一件真活练手，我验收过才算毕业。
```

## 课程

接到任务 → 定架构 → 建 bot → 配 skill → 派活验收 → 复盘

| 课 | 学会什么 |
|---|---|
| [1 接任务](course/1-接任务.md) | 判断要不要团队，把活拆开、排好先后 |
| [2 定架构](course/2-定架构.md) | 先用现有的人，再决定建不建新 bot |
| [3 建 bot](course/3-建bot.md) | 写岗位说明，请主人批准 |
| [4 配 skill](course/4-配skill.md) | 按工种挑、装前审、装后比 |
| [5 派活验收](course/5-派活验收.md) | 写任务单、查证据、处理失败 |
| [6 复盘](course/6-复盘.md) | 记账、调整分工、精简团队 |

## 在哪些平台能用

| 平台 | 到哪一步了 |
|---|---|
| [Orca](platforms/orca.md) | 走过入学、必问主人和出方案，还没有带队交付过 |
| [Claude Code](platforms/claude-code.md)、[OpenClaw](platforms/openclaw.md) | 有说明，没走过 |
| [Codex](platforms/codex.md)、[反重力](platforms/antigravity.md)、[OpenCode](platforms/opencode.md) | 命令和路径核对过官方文档，没走过 |

## 它带什么回去

- [build-team](build-team/SKILL.md)：接到任务就照着拆团队，带岗位库、模型选法和工种 skill。
- [踩坑经验](build-team/踩坑经验.md)：我们真遇到过的问题和以后怎么做。
- [带队手册](templates/lead-bot-team/SKILL.md)：填的是它自己的团队。
- [ask-dot](channels/ask-dot/SKILL.md)：可选，你有 Dot 才装。
- [muse](channels/muse.md)：可选，你有 Muse 才接。

## 它不会做什么

上课期间，它只在自己的文件夹里写东西。建 bot、装 skill、改别的 bot，都要先得到你的同意。

## 现状

第一版草稿。试课结果和已知不足见 [试课记录](试课记录.md)。

## 许可证

[MIT](LICENSE)。`skills-catalog/` 里推荐的外部 skill 各有自己的许可证，以原仓库为准。
