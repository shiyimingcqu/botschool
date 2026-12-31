# OpenClaw

**OpenClaw 客户端未实测。** 需要 Node.js 20 或更新版本。先确认哪些 agent 可以用这份技能。

没下载仓库？复制 [README 里的 npx 命令](../README.md#可选自己先装好建队技能)，把最后的 `codex` 换成 `openclaw`。已下载仓库的话，在仓库根目录运行下面的命令。

## 装好后怎么确认

1. `node scripts/install.mjs openclaw --dry-run` 先看会写到哪里。默认入口是 `~/.openclaw/skills/build-team/SKILL.md`，使用这个目录的 agent 共享。`~` 代表你的用户主目录。
2. `node scripts/install.mjs openclaw` 安装。以后用新版教材再运行一次就能更新。已有自己的 `build-team` 文件夹时，安装器会停下。
3. `node scripts/install.mjs openclaw --check` 核对教材文件。再运行 `openclaw skills info build-team` 对照来源路径，用 `openclaw skills list --eligible` 看能否使用。工作区的同名技能优先。使用默认状态目录时，`~/.agents/skills/` 也排在 `~/.openclaw/skills/` 前面。agent 的技能名单也会影响结果。
4. 卸载前用 `node scripts/install.mjs openclaw --uninstall --dry-run` 预览。去掉 `--dry-run` 才会删除工具安装且你没改过的文件。

只给一个工作区用时，每条安装器命令都加 `--dir "工作区的实际路径/skills"`。如果改过 `OPENCLAW_STATE_DIR`，要共享就用 `--dir` 指向那个目录下的 `skills`。安装器不会自动读取 OpenClaw 的设置。

[官方技能说明](https://docs.openclaw.ai/tools/skills)列出目录和格式：`SKILL.md` 开头用 YAML 写名称 `name: build-team` 和一行用途 `description`，下面是 Markdown 正文。查看命令见[官方命令说明](https://docs.openclaw.ai/cli/skills)。

## 建 agent

先拿到主人同意，再运行 `openclaw agents add <名字> --workspace <目录> --non-interactive`，这条命令不会再询问。没开沙箱时，agent 仍能碰到工作区外的文件。见[创建命令](https://docs.openclaw.ai/cli/agents)和[多 agent 说明](https://docs.openclaw.ai/concepts/multi-agent)。
