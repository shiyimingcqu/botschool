# Orca

- **看手下**：`orca bot list`
- **派活**：`orca orchestration send --to bot:<名字> --type handoff --subject '<活>' --body-file <任务单>`
  只要意见、活还是你的：把 `handoff` 换成 `question`。
- **临时工**：用 worker，先看 `orca skills get orchestration`。
- **建 bot**：`orca bot create --offer --name '<名字>' --purpose '<一句话职责>'`
  这只会给主人一张卡片，主人点了才会建。可以加 `--agent`、`--model`。
  卡片只能建在你所在的这台电脑。要建在别的电脑，就给主人名称和说明，请主人在那台的左边栏新建。`--on` 只认保存过的 Orca 服务器，多数人没有。
- **装 skill**：每个 bot 家目录下有自己的 `skills/<名字>/SKILL.md`，放进去只归它用。没有专门的安装命令。
  不要直接改别的 bot 的文件夹；发 handoff 让它自己装，写明来源、版本和怎么证明装好了。
- **盘点模型**：`orca agent installed` 看装了哪几家；`orca agent models --agent <哪一家>` 看型号，要连后面的说明一起看；`orca account list` 看有几个账号，里面有邮箱，不要抄进方案。每台电脑分别查。
  Orca 只列它能直接开的那几家。没列出的命令行工具和桌面软件（比如 ChatGPT、Muse）要另外查。
  这些命令不显示剩余额度，要到各家自己的用量页面看，或者问主人。
- 命令会变，用之前先看 `orca <命令> --help`。
