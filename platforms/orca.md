# Orca

- **看手下**：`orca bot list`
- **派活**：`orca orchestration send --to bot:<名字> --type handoff --subject '<活>' --body-file <任务单>`
  只要意见、活还是你的：把 `handoff` 换成 `question`。
- **临时工**：用 worker，先看 `orca skills get orchestration`。
- **建 bot**：`orca bot create --offer --name '<名字>' --purpose '<一句话职责>'`
  这只会给主人一张卡片，主人点了才会建。可以加 `--agent`、`--model`、`--on <服务器>`。
- **装 skill**：每个 bot 家目录下有自己的 `skills/<名字>/SKILL.md`，放进去只归它用。没有专门的安装命令。
  不要直接改别的 bot 的文件夹；发 handoff 让它自己装，写明来源、版本和怎么证明装好了。
- 命令会变，用之前先看 `orca <命令> --help`。
