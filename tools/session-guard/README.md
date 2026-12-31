# OpenCode 防外泄检查

用 Node.js 24 在**自己信任的本地终端**运行，不用装包，不联网。清单和生成的规则都可能暴露私人路径，别交给会录制对话的模型，别放进公开仓库。

以下命令在 BotSchool 根目录运行。开工前按任务选一种配置，脚本只打印，不改文件。

## 只读资料、出方案：整个工作文件夹禁用命令行

```sh
node tools/session-guard/guard.mjs rules --read-only
```

不用清单。新建一个独立的工作文件夹，放在其他项目和 Git 工作树之外，只放这次允许读取的资料。把输出的整份 JSON 保存为该文件夹里的 `opencode.json`（UTF-8），再从这个文件夹启动 OpenCode。已有配置时请合并 `policies`，别覆盖原文件。

这份策略拒绝命令行、编辑、写入、启动子助手和访问外部目录。我们用 `opencode2 run` 实测：文件夹内能读，跑命令、写文件和读文件夹外的内容都报 `Blocked by configuration policy`。它没有禁用网络或所有插件，文件夹里仍不能放私密资料。

**每次改完都要试。** 让 OpenCode 的 shell 工具运行 `echo canary`，确认报上面的拦截错误。实测只改 `XDG_CONFIG_HOME` 没用：`opencode2 run` 默认连接后台共用服务，服务不会按这一次命令传入的环境变量重新找配置。

## 需要命令行：按命令和路径拦截

在仓库外建一个 UTF-8 文本文件，每行写一个项目名、客户名或路径。空行和 `#` 开头的行会跳过，行号照算。例如：

```text
# 以下都是假名
项目甲
C:\假项目
```

把示例文件名换成自己的：

```sh
node tools/session-guard/guard.mjs rules --words ../words.txt
```

把标准输出里的 `policies` 手动合入本机 `opencode.jsonc`；已有规则就把新条目追加到数组末尾。脚本不会改配置。让 OpenCode 的 **shell 工具**运行提示里的假命令 `echo orca-guard-test bot list`。它只会回显文字。看到 `Blocked by configuration policy` 才算拦住；如果回显了文字，先停下检查配置。

**逐条拦总会有遗漏。** 我们遇到过列 bot 被拦后，诊断命令又带出了其他项目的名字和路径。现在也拦常见的诊断、账号、主机、环境、项目和会话查询，但新命令、别名或脚本仍可能漏过。能不用命令行就选上面的只读用法。

只有带 `/` 或 `\` 的条目会生成路径读写和命令拦截规则；项目内用相对路径（如 `./私有目录`），项目外用完整路径。文字匹配可能误拦同名路径。详见 [OpenCode 策略](https://opencode.ai/docs/policies)。

## 开工几分钟后：查本地记录

```sh
node tools/session-guard/guard.mjs scan --words ../words.txt --db ../sessions.db --since 1
```

只读指定的 OpenCode V2 会话库。`--since 1` 查最近一小时的消息，可改为正小数；加 `--session 会话编号` 只查一段会话。都省略就查全库。

命中退出码 **1**，按标题、UTC 时间、消息步骤 `seq`、工具、清单原行号和出现次数输出，忽略大小写和斜杠方向。标题命中按会话更新时间单列，步骤和工具为 `—`。含词或疑似含凭据的标题会整条遮盖，未知工具名不原样显示。分享前仍要检查普通标题中有没有漏列的私密信息。没命中时无输出，退出码 **0**；参数、清单或库有问题时退出码 **2**。
