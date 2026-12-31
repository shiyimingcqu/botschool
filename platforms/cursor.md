# Cursor

**Cursor 客户端未实测。** 这里安装到本机用户目录，需要 Node.js 20 或更新版本。

没下载仓库？复制 [README 里的 npx 命令](../README.md#可选自己先装好建队技能)，把最后的 `codex` 换成 `cursor`。已下载仓库的话，在仓库根目录运行下面的命令。

1. `node scripts/install.mjs cursor --dry-run` 先看路径。入口应是 `~/.cursor/skills/build-team/SKILL.md`，`~` 代表你的用户主目录。
2. `node scripts/install.mjs cursor` 安装。用新版教材再运行一次就能更新。已有自己的 `build-team` 文件夹时，安装器会停下。
3. `node scripts/install.mjs cursor --check` 核对教材文件。再打开本机的 Agent 聊天框，输入 `/`，搜索 `build-team`。客户端会查找子目录里的 `SKILL.md`，所以也可能看到教材里的岗位技能。如果 `~/.agents/skills/` 里也有一份，官方没写明哪份优先。
4. 要卸载，先用 `node scripts/install.mjs cursor --uninstall --dry-run` 预览。去掉 `--dry-run` 才会删除工具安装且你没改过的文件。

[Cursor 官方技能文档](https://cursor.com/docs/skills)目前跳转到 [Agents Window 技能说明](https://docs.grok.com/build/agents-window/skills)。该页列出本机目录、聊天框用法和文件格式：`SKILL.md` 开头用 YAML 写与文件夹同名的 `name: build-team` 和用途 `description`，下面是 Markdown 正文。云端使用还涉及同步，安装器不会改同步设置。
