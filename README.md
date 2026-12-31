# BotSchool · 让你的 bot 学会带团队

**请了十个 AI 员工，最忙的是你？**

BotSchool 教 AI 去带 AI。你只跟领导 bot（带队的 AI）说话：点头，它就带队交一件、接一件。员工卡住先找它；它解决不了，或需要你拍板，才来找你。

[试试组队演示](https://shiyimingcqu.github.io/botschool/#demo) · [看 61 秒介绍动画](https://shiyimingcqu.github.io/botschool/#film) · 免费开源

## 一条提示词入学

第一步：复制下面这条提示词，发给能读网页、能在自己文件夹里写文件的 AI。

```
去 https://github.com/shiyimingcqu/botschool 读 ENROLL.md，照着学会带团队。学完告诉我你能帮我做什么，再问我第一个任务，然后按学到的方法组队，带队做完。建 bot、装东西之前先问我。
```

还没装 Orca，也可以先发给 WorkBuddy 或 Codex。它问你用哪个平台时，回答 Orca，它就会[一步步带你配置](platforms/orca-setup.md)，再交给 Orca 里的领导 bot。Orca 免费，干活用的是你自己 AI 账号的额度。

**推荐在 [Orca](https://orca.dev/) 里用，功能最全。** 其他平台也能学拆活、分工和验收，但多数平台的手下干完就散：

| 带队功能 | Orca | 其他平台 |
|---|---|---|
| 拆任务、定分工、选模型、配技能 | 能 | 能 |
| 手下长期在岗、有记忆 | 能 | 多数临时组队，干完就散 |
| 互相派活、卡住找领导 | 能 | 靠主对话转达 |
| 派活给 ChatGPT Dot 和 Muse | 能，目前限 Windows | 还没接 |

OpenClaw 官方文档说明能建长期 agent（能长期干活的 AI），我们还没试走。表中“能”指平台有这个功能；所有平台都还没测完带队交付。

### 可选：自己先装好建队技能

安装、更新或卸载前，请先保存改动，关掉正在编辑这些教材文件的编辑器。

如果 AI 下载或存放教材时被拦住，你可以在电脑上打开终端，复制下面一行运行（需要 Node.js 20 或更新版本，自带 npx）。这是 Codex 的例子；用 Claude Code 就把最后的 `codex` 换成 `claude-code`，反重力换成 `antigravity`，OpenCode 换成 `opencode`。

```sh
npx https://github.com/shiyimingcqu/botschool/archive/refs/tags/v0.1.2.tar.gz codex
```

也可以把 `codex` 换成 [`openclaw`](platforms/openclaw.md)、[`workbuddy`](platforms/workbuddy.md)、[`cursor`](platforms/cursor.md)、[`gemini-cli`](platforms/gemini-cli.md) 或 [`copilot-cli`](platforms/copilot-cli.md)。装好后，点对应的链接看怎么确认客户端找到了技能。

Orca 只给指定的 bot 装：把 `codex` 换成 `orca --dir "领导 bot 的家目录"`，引号里填实际路径。已下载仓库的，也可以在仓库里运行 `node scripts/install.mjs codex`。

在原安装命令末尾加 `--check` 核对教材文件，加 `--dry-run` 预览要写的文件，加 `--uninstall` 卸载。每次选一种，保留原来的平台和目录。预览比核对多算一份安装记录。更新时用这里最新的命令，里面的版本号会变。更新和卸载都会保留并列出你改过的教材。遇到已有的同名文件夹，工具会先核对安装记录，确认不了就停下。

在仓库根目录运行 `node scripts/doctor.mjs`（安装包里的命令叫 `botschool-doctor`），就能检查 Node.js、Git、十个平台和建队教材。支持 Claude Code、Codex、反重力、OpenCode、OpenClaw、WorkBuddy、Cursor、Gemini CLI、GitHub Copilot CLI 和 Orca，只用其中一个就行。要查某个 Orca 助手的教材，加 `--orca-dir "助手的家目录"`；要看完整结果，加 `--json`。

只运行过上面的 npx 命令，检查工具不会常驻电脑。没下载仓库也能这样查：

```sh
npx --package=https://github.com/shiyimingcqu/botschool/archive/refs/tags/v0.1.2.tar.gz botschool-doctor
```

看到“还没有可检查的平台”，说明工具没找到客户端。先用原安装命令加 `--check` 核对文件，再开新对话确认 AI 能找到建队技能。工具不会检查你有没有登录。

**装好后，还要把上面的[入学提示词](#一条提示词入学)发给你的领导 AI**，告诉它 `build-team` 已经装好。工具只装建队技能和配套资料，六节课仍要读，带队手册还要按你的情况填写。

## 学完能做什么

**1. 一句话拉起团队，列清人数、分工、模型和技能。**

组队前，它先看你接了哪些模型、几个账号、额度（能用多少）剩多少。**每次都先问你四件事**：额度对不对；要快、平衡还是要省；做到什么程度；额度能用多少。

你答了，它再定几个 bot、每个干什么、任务多难、用什么模型、装哪些 skill（技能包），列成一份方案给你批准。见 [build-team](build-team/SKILL.md)。

批准前，请领导 AI 照仓库里的 `templates/方案.md` 写好方案，告诉你文件存在哪。可以在仓库根目录运行 `node scripts/plan-check.mjs plan.md`，也可以把上面 npx 检查命令末尾的 `botschool-doctor` 换成 `botschool-plan plan.md`。把 `plan.md` 换成实际方案路径，路径里有空格就加双引号。

它会按行指出分工、模型、技能和验收安排里可能漏写或写错的地方，不会改动原文。即使显示“0 处错误”，也要看提醒：没认出岗位表就没法逐岗查。请你再核对每个人能改哪里、额度是否说清，最后由你批准开工。

一个真实项目一天有 100 多条派活，大部分交接和返工都没惊动主人。数字来自该项目的派活记录，不代表学员成绩。

有 ChatGPT Dot 或 Meta Muse 的账号，还能不加钱扩团队：

**2. 它还能指挥 ChatGPT Dot。**（实验功能）

Dot 是 ChatGPT 里的助手，需要能用它的 ChatGPT 套餐。装一个 skill，你的 bot 就能直接给 Dot 派活，一次可以开 6 个 GPT-6.2 Astra 子代理（临时帮手）。**走 Dot 单独的额度，不占你的 Codex 额度。**

Dot 做完把结果带回来，不用你来回复制粘贴，每次问答都有记录。想自己用，也可以在 Orca 左边栏放一个 Dot，点开就聊。见 [ask-dot](channels/ask-dot/SKILL.md)。

| 我们实测过 | 结果 |
|---|---|
| 短问答 | 约 30 秒一个来回 |
| 查公开资料、比较方案 | 约 1 分钟 |
| 20 项对照的长回答，175 行 | 完整取回 |
| 让 Dot 等 6 分钟再回答，中途断开 | 之后按编号取回，没有重做 |

用它要满足：ChatGPT 账号能用 Dot；一台开着的 Windows 电脑，装了 Orca 和 Codex CLI（命令行版）。它靠的是 Codex 里默认关闭的测试功能，OpenAI 改动后可能失效。Dot 的答案也会有错漏，重要结论要另外核对。

**3. 它也能给 Meta Muse 派活。**（实验功能）

Muse 是 Meta 的 AI 助手，免费个人版也能接，邀请好友最多能领 300 亿 token（AI 用量单位）：左边栏放一个 Muse 转接 bot，任务和结果走本机的一个文件夹，不用服务器，不用交出密码。Muse 自己定时来领，做完自己交回。

实测让它查三个平台的官方文档，约 8 分半交回（含中途暂停），12 句原文全部对得上。它能自己做哪些事，由你在 Muse 里说一次。见 [muse](channels/muse.md)。

没有 Dot 和 Muse 也能组队。给外援派活前，先确认材料可以发给对应服务，去掉敏感信息。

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

课程教拆任务、定分工、选模型、配技能和验收。完整带队交付还没有在哪个平台测完。

Claude Code、Codex、反重力、OpenCode 的带队方式相同：临时子 agent 干完就散，岗位说明可复用；派活和求助靠主对话转达，要一直干下去就得保持主对话开着。

| 平台 | 怎么带队 | 试走到哪一步 |
|---|---|---|
| [Orca](platforms/orca.md) | 完整版。左边栏的 bot 长期在岗、有记忆，能互相派活，卡住找领导。Dot 和 Muse 目前只接在 Orca + Windows 上。 | 已走过入学、提问和提交方案。 |
| [Claude Code](platforms/claude-code.md) | 临时子 agent，见上。 | 只有说明，没试走。 |
| [Codex](platforms/codex.md) | 临时子 agent，见上。 | 新版提示词在本地副本试过：确认平台、说清差别、读课、问第一个任务；四问和方案那一轮没测。旧版交互试走只到草案：Codex 的权限限制挡住了下载教材和写文件，两个技能没备齐，四项没问齐，缺逐岗模型和技能。旧版非交互模式靠人工协助提交过方案。 |
| [反重力](platforms/antigravity.md) | 临时子 agent，见上。 | 线上新版从介绍页提示词走到了团队方案：确认平台、说清差别、读课、问任务、问齐四项，再给方案。没批准开工，没测装技能和交付。 |
| [OpenCode](platforms/opencode.md) | 临时子 agent，见上。 | 用自带免费模型走到了团队方案，中断后能续接，方案末尾只问是否批准开工。但问任务时混问了装技能，没确认剩余额度就给了方案，教材已补，没重测。没测装技能和交付。 |
| [OpenClaw](platforms/openclaw.md) | 官方文档说明能建长期 agent，派活和求助方式尚未实测。 | 只有说明，没试走。 |
| [WorkBuddy](platforms/workbuddy.md) | 可当 Orca 配置向导，也可按自己的权限读课。官方说明有多智能体并行，未确认能否手动建子 agent。 | 仅核对官方说明，没试走。 |
| [Cursor](platforms/cursor.md)、[Gemini CLI](platforms/gemini-cli.md)、[GitHub Copilot CLI](platforms/copilot-cli.md) | 可用安装器把教材放进各自的技能目录。 | 测过文件安装，没在客户端里试走。 |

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

## 修改内容

提交前，在仓库根目录运行 `node scripts/check.mjs` 和 `node scripts/check-course.mjs`，无需安装依赖。如果检查报错，按提示的文件名和行号修改后再运行一次。

改了随安装包一起发的教材，就要升版本号。先用 `node scripts/release.mjs patch --dry-run` 预览，确认后去掉 `--dry-run`，就会一起更新 `package.json` 和文档里的下载地址。`patch` 把最后一位加一；换成 `minor` 会把中间一位加一、最后一位归零，也可以直接填更高的版本号（如 `1.2.3`）。改完再跑一次检查。工具不会替你提交、打标签或推送。

改了介绍页，再用 Node.js 22.4 以上版本和本机的 Edge 或 Chrome 运行 `node scripts/check-page.mjs`，加 `--shots <文件夹>` 可保存截图。

## 许可证

[MIT](LICENSE)。`skills-catalog/` 里推荐的外部 skill 各有自己的许可证，以原仓库为准。
