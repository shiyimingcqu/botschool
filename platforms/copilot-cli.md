# GitHub Copilot CLI

**GitHub Copilot CLI 客户端未实测。** 需要 Node.js 20 或更新版本。

没下载仓库？复制 [README 里的 npx 命令](../README.md#可选自己先装好建队技能)，把最后的 `codex` 换成 `copilot-cli`。已下载仓库的话，在仓库根目录运行下面的命令。

1. `node scripts/install.mjs copilot-cli --dry-run` 先看路径。个人技能入口应是 `~/.copilot/skills/build-team/SKILL.md`，`~` 代表你的用户主目录。
2. `node scripts/install.mjs copilot-cli` 安装。用新版教材再运行一次就能更新。已有自己的 `build-team` 文件夹时，安装器会停下。
3. `node scripts/install.mjs copilot-cli --check` 核对教材文件。再在 GitHub Copilot CLI 对话里输入 `/skills reload`，然后用 `/skills get build-team` 查看加载位置。它也会读 `~/.agents/skills/`，有同名技能时官方没写明哪份优先，请核对路径。
4. 要卸载，先用 `node scripts/install.mjs copilot-cli --uninstall --dry-run` 预览。去掉 `--dry-run` 才会删除工具安装且你没改过的文件。

[GitHub 官方说明](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-skills)列出个人技能目录、检查命令和文件格式。每个技能单独一个文件夹，`SKILL.md` 开头用 YAML 写小写名称 `name: build-team` 和用途 `description`，下面是 Markdown 正文。
