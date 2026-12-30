# OpenClaw

依据官方文档整理，本校还没有实测。

- **建 agent**：`openclaw agents add <名字> --workspace <目录> --non-interactive`
  这条命令不会替你问主人，所以先拿到同意再运行。
- **装 skill**：`<workspace>/skills` 里的只归这个 agent；也可以在配置里给每个 agent 设 skill 名单。
- 工作区不是沙箱：没开沙箱时，它仍能碰到电脑上别的文件。
- 文档：<https://docs.openclaw.ai/concepts/multi-agent>、<https://docs.openclaw.ai/tools/skills>
