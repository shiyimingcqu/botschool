# WorkBuddy

沿用入学时已确认的平台，没指定才问主人要在哪个平台带队。选了 Orca，就由当前 WorkBuddy 对话按 [Orca 配置向导](orca-setup.md) 从第 1 步开始，交班后退出。选 WorkBuddy 本身，继续按 [入学须知](../ENROLL.md) 读课。别为读课擅自安装技能、扩大权限或改设置。

## 安装本机技能

**WorkBuddy 客户端未实测。** [官方常见问题](https://www.workbuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/FAQ)的换电脑说明写明，自定义技能放在 `~/.workbuddy/skills/`，同一台电脑上的 WorkBuddy 账号共用。`~` 代表你的用户主目录。官方没有说明直接放入文件后是否会自动加载。

先征得主人同意，准备好 Node.js 20 或更新版本。没下载仓库？复制 [README 里的 npx 命令](../README.md#可选自己先装好建队技能)，把最后的 `codex` 换成 `workbuddy`。已下载仓库的话，在仓库根目录运行下面的命令。

1. `node scripts/install.mjs workbuddy --dry-run` 预览。入口应是 `~/.workbuddy/skills/build-team/SKILL.md`。
2. `node scripts/install.mjs workbuddy` 安装。用新版教材再运行一次就能更新。已有自己的 `build-team` 文件夹时，安装器会停下。
3. `node scripts/install.mjs workbuddy --check` 核对教材文件。再到左栏“专家·技能·连接器 → 技能 → 已安装”搜索 `build-team`，确认开关已打开，在新对话里试用一次。
4. 要卸载，先用 `node scripts/install.mjs workbuddy --uninstall --dry-run` 预览。去掉 `--dry-run` 才会删除工具安装且你没改过的文件。

如果列表里找不到，先别重复安装。可以按[官方技能说明](https://www.workbuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Skills-Market)手动上传：

1. 把 `build-team` 复制到别处，只从副本里去掉安装清单 `.botschool-install.json`，再把副本压成 ZIP。别打包整个 `.workbuddy`。
2. 留好 ZIP，按上面的第 4 步卸载工具写入的文件。原目录里还有个人文件时先停下核对，避免同名冲突。
3. 选择“添加技能 → 上传技能”，选中 ZIP。上传后到“已安装”核对，后续也在界面里管理。

[官方格式说明](https://open.workbuddy.cn/docs/skill)：技能文件夹里放 `SKILL.md`，开头用 YAML 写 `name` 和 `description`，下面是 Markdown 正文。这里装的是本机教材，没加上架市场用的展示名、作者和版本等字段。

## 按当前任务的实际权限办

| 能力 | 官方说明与使用边界 |
|---|---|
| 读网页 | [更新记录](https://www.workbuddy.cn/docs/workbuddy/Changelog-5.14.2) 确认支持网页读取。[Agent Browser](https://www.workbuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/WorkBuddy-Zero-Cost-Skill-Top-10/Agent-Browser) 可打开网页、展开内容和读取信息。先看现有工具，不能访问就请主人提供教材原文，不用搜索摘要冒充原文。 （2026-12-30） |
| 写本机文件 | [官方概览](https://www.workbuddy.cn/docs/workbuddy/Overview) 说明授权后可读取、整理和修改本地文件。在主人授权的工作区内只写自己的练习文件夹。写入受 [权限和沙箱](https://www.workbuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Permission-Modes) 限制，被拦就报出要写什么、需要什么批准。 （2026-12-30） |
| 运行命令 | [终端命令在本机执行](https://www.workbuddy.cn/docs/workbuddy/Assistant-Guide#qq-机器人接入指南)，系统级命令可能要确认。支持终端的任务可在 [右侧边栏](https://www.workbuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Right-Sidebar) 新标签页打开终端。没有入口或无执行权限就按下方文字流程走。 （2026-12-30） |
| 建子 agent | [产品介绍](https://www.workbuddy.cn/docs/workbuddy/From-Beginner-to-Expert-Guide/Product-Guide) 写有多智能体并行处理。[系统设置](https://www.workbuddy.ai/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/System-Settings) 介绍复杂任务自动组队。手动建子智能体的入口，官方没写明。能否逐个指定模型和长期保留独立子 agent **待核实**。先看当前任务提供的工具，不能派活就只交岗位说明和方案，不报已建队。 （2026-12-30） |
| 装 skill | 先征得主人同意。市场技能可在对话中确认安装。本机教材见[安装本机技能](#安装本机技能)。[国际站技能说明](https://www.workbuddy.ai/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Skills)说，上传或创建的技能默认可供所有项目使用。 |

[云端助理](https://www.workbuddy.cn/academy/course/2128099713723207680/2129907580839014408) 可在客户端关闭后继续工作。[本机自动化](https://www.workbuddy.ai/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/Automation) 要电脑开机、不休眠且 WorkBuddy 正在运行。[记忆设置](https://www.workbuddy.ai/docs/workbuddy/From-Beginner-to-Expert-Guide/Function-Description/System-Settings) 提到跨会话记忆，长期规矩文件名官方没写明（2026-12-30）。

## 不能运行命令时

一次只引导一个界面动作，等主人说看到什么再继续。先请主人确认目标电脑上已有能用的 AI 命令行会话，再看 Orca 主窗口和 Settings → Agents 中的工具，最后看侧边栏 Bots。缺哪一步就按向导对应章节补，不要求主人交出账户信息。看不到结果就标待确认，不能写进度时请主人保存脱敏的进度行。交班直接复制向导第 4 步的整段话，不增加 WorkBuddy 前缀。

2026-12-30 核对腾讯 WorkBuddy 官方资料，2026-12-31 补查本机技能目录与安装方法。
