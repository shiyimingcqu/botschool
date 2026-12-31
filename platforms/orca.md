# Orca

- **看手下**：`orca bot list`
- **派活**：`orca orchestration send --to bot:<名字> --type handoff --subject '<活>' --body-file <任务单>`
  只要意见、活还是你的：把 `handoff` 换成 `question`。
- **临时工**：用 worker，先看 `orca skills get orchestration`。
- **建 bot**：`orca bot create --offer --name '<名字>' --purpose '<一句话职责>'`
  这只会给主人一张卡片，主人点了才会建。可以加 `--agent`、`--model`。
  卡片只能建在你所在的这台电脑。要建在别的电脑，照 `build-team/SKILL.md` 第 7 步请主人建。`--on` 只认保存过的 Orca 服务器，多数人没有。
- **装 skill**：每个 bot 家目录下有自己的 `skills/<名字>/SKILL.md`，放进去只归它用。主人可用[学校的安装工具](../README.md#可选自己先装好建队技能)装 `build-team`：`npx https://github.com/shiyimingcqu/botschool/archive/refs/tags/v0.1.2.tar.gz orca --dir "这个 bot 的家目录"`，引号里填实际路径。
  不要直接改别的 bot 的文件夹；发 handoff 让它自己装，写明来源、版本和怎么证明装好了。
- **盘点模型和查额度**：`orca agent installed` 看装了哪几家；`orca agent models --agent <哪一家>` 看型号，要连后面的说明一起看；`orca account list --json` 一次看账号数和额度（看里面的 `rateLimits`：`session` 是 5 小时的，`weekly` 是一周的，`usedPercent` 是已经用掉的百分比——算剩余用 100 减它，别把已用当成剩余，`resetsAt` 是重置时间）。Codex 和反重力实测能看到；没登录、按 API 付费的看不到，就问主人。输出里有邮箱，不要抄进方案或发出去。
  每台电脑分别查；进不去别的电脑就写“查不到”，问主人。Orca 只列它能直接开的那几家，没列出的命令行工具和桌面软件（比如 ChatGPT、Muse）要另外查。
- 命令会变，用之前先看 `orca <命令> --help`。
