# Gemini CLI

**Gemini CLI 客户端未实测。** 需要 Node.js 20 或更新版本。

没下载仓库？复制 [README 里的 npx 命令](../README.md#可选自己先装好建队技能)，把最后的 `codex` 换成 `gemini-cli`。已下载仓库的话，在仓库根目录运行下面的命令。

1. `node scripts/install.mjs gemini-cli --dry-run` 先看路径。入口应是 `~/.gemini/skills/build-team/SKILL.md`，`~` 代表你的用户主目录。反重力用另一个目录，要装反重力请选 `antigravity`。
2. `node scripts/install.mjs gemini-cli` 安装。用新版教材再运行一次就能更新。已有自己的 `build-team` 文件夹时，安装器会停下。
3. `node scripts/install.mjs gemini-cli --check` 核对教材文件。再在 Gemini CLI 对话里输入 `/skills reload`，然后用 `/skills list` 查找 `build-team`。如果 `~/.agents/skills/` 也有同名技能，Gemini CLI 优先用那一份。
4. 要卸载，先用 `node scripts/install.mjs gemini-cli --uninstall --dry-run` 预览。去掉 `--dry-run` 才会删除工具安装且你没改过的文件。

[官方仓库：目录、优先顺序和命令](https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/skills.md) · [官方教程：文件格式和检查步骤](https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/tutorials/skills-getting-started.md)。文件名要写成 `SKILL.md`，开头用 YAML 写 `name: build-team` 和用途 `description`，下面是 Markdown 正文。
