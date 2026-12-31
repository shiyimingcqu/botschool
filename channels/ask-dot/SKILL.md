---
name: ask-dot
description: 直接和主人的 ChatGPT Dot 对话或派活，并拿回它的回答。主人说“问问 Dot”“让 Dot 做”时用。不经过转接员，也不用 Offhand。
---

# 直接和 Dot 对话

> 实验功能。2026-12-30 在 Windows + Codex CLI 0.180.0 + Orca 上实测，结果见仓库的 `试课记录.md`。

## 开始前

- 主人同意你进入他和 Dot 的聊天（屏幕上会看到最近的消息）。
- 那台电脑开着，能运行 `orca` 和 Codex CLI，已用主人的 ChatGPT 账号登录；主人能用 Dot。
- 脚本 `ask-dot.ps1` 要在那台 Windows 电脑上运行。

## 怎么用

用环境变量传内容：

| 变量 | 填什么 |
|---|---|
| `DOT_MESSAGE` | 要说的话。写清做什么、不许做什么、交回什么。也可以存成 UTF-8 文件，用 `-MessageFile` 传，引号多时更稳 |
| `DOT_FROM` | 你的名字，记账用 |
| `DOT_WORKTREE` | Orca 里 Codex 已信任的文件夹，如 `path:C:\...` |
| `DOT_HANDLE` | 第二轮起，填上一轮返回的 `handle` |
| `DOT_EXTRA` | 可选，主人的固定要求，每句话都会附上，如用哪个模型的子代理干活 |
| `DOT_CODEX` | 可选，指定用哪一份 Codex |

运行 `powershell -NoProfile -ExecutionPolicy Bypass -File ask-dot.ps1`，最后一轮加 `-Close`。要等几分钟的活放后台跑，用 `-TimeoutSeconds` 设最长等待。

`-Message` 和 `-MessageFile` 只能选一个。指定文件时只读该文件，读不到也不会改发 `DOT_MESSAGE`。两者都不指定才用 `DOT_MESSAGE`。

正文和附言保留中文、表情、制表符、缩进和换行（CRLF、CR 统一成 LF）。遇到 Esc、Ctrl+C、退格等其他控制字符，整条拒发。加上编号、附言和回答要求，再转义双引号和它前面的反斜杠后，最多 32000 个 UTF-16 单元，给 Windows 命令和终端编号留空间。常用汉字算 1 个，多数表情算 2 个。换成文件也不能绕过长度限制。

返回一行 JSON：`ok`、`id`、`handle`、`seconds`、`reply`、`error`、`logFailed`。`logFailed` 为 true 表示记录没写全，**不要因为缺日志就重发**。如果已经按过回车，脚本会保留真实的回答或失败原因。

## 退出码和下一步

表里的“没发”只指这次调用。用 `-FetchId` 取回答时，即使这次失败，也不要重新派原来的活。

| 退出码 | error 原文 | 这时该怎么办 |
|---|---|---|
| 0 | `null` | 已拿到回答，核对内容，不重发。 |
| 2 | `no message` | 没发，补上正文再试。 |
| 2 | `no worktree` | 没发，填工作目录或有效的终端编号再试。 |
| 2 | `choose either -Message or -MessageFile; nothing was sent` | 只选一种传法，再试。 |
| 2 | `cannot read message file; nothing was sent` | 检查文件路径、权限、占用和 UTF-8 编码，再试。 |
| 2 | `message or extra contains control characters; nothing was sent` | 删除正文或附言中的控制字符，再试。 |
| 2 | `message too long after escaping; shorten it; nothing was sent` | 缩短正文或附言，再试。 |
| 2 | `invalid fetch id; expected DHHmmss; nothing was sent` | 复制原来的 id 重新取，不重发问题。 |
| 3 | `busy: another bot is talking to Dot` | 没发，等另一个 bot 结束后再试。 |
| 4 | `orca command not found; nothing was sent` | 让这台电脑能运行 orca，再试。 |
| 4 | `terminal was not created` | 没发，检查工作目录和终端是否创建成功，再试。 |
| 4 | `Codex did not become ready; a person should look at the terminal` | 没发，请人查看启动画面，处理后再试。 |
| 5 | `not in the Dot conversation; nothing was sent` | 先确认进入了 Dot 聊天，再试。 |
| 6 | `timed out; Dot may still be working, so read the chat before sending again` | 不重发，稍后按原编号取回答。 |
| 7 | `the text did not reach the input box; nothing was sent` | 没按回车，检查输入框再试。 |
| 8 | `not confirmed as sent; read the chat before sending again` | 已按回车，先看聊天，确认没发出才能重发。 |
| 9 | `terminal unavailable; if closed, open a new one; nothing was sent` | 检查终端。若已关闭，清空 DOT_HANDLE 并填 DOT_WORKTREE，重新开一个再试。 |
| 9 | `terminal unavailable; read the chat before sending again` | 可能已经发出，先看聊天，恢复终端后按原编号取回答。 |
| 10 | `cannot write the log; nothing was sent` | 没发，换成能写的 -LogDir 再试。 |

## 规矩

- `ok` 是 false 就照 `error` 说，不要编结果。
- 不确定是否发出时先看聊天，免得重复派活。如果没有收到 JSON，也按不确定处理。
- 双引号会原样送到；Dot 分几条回答也会收齐。代码里超过一屏宽的长行，取回时会被折成几行。
- 回答超过一屏，脚本会翻页拼完整。出现 `[lines may be missing here]` 说明那里可能缺行，照实说。
- 超时的活，过一阵用 `-FetchId <编号> -Close` 去取结果。用上次返回的 `id`，例如 `D235958`（大写 D 加 24 小时制的时、分、秒，各两位）。取回答时忽略新消息和消息文件，不会让 Dot 重做。
- 出现 busy，说明别的 bot 正在和 Dot 说话，过会儿再来。
- Dot 的回答要核对。它说“做完了”不等于做对了。
- 付款、删除、对外发送，要主人亲自确认。
- 不要把密码、密钥、客户资料发给 Dot。

## 记录

默认记到那台电脑的 `用户文件夹\dot-log\年-月.jsonl`，可用 `-LogDir` 换目录。记录谁、什么时候、说了什么、是否确认发出、Dot 回了什么或为什么失败。只有实际发出的话才会留在 Dot 聊天里。

### 记到 Orca 事项卡

主人平时看这里，由你（派活的 bot）来写，脚本不会自动写：

1. 派活前建卡：`orca bot item add --title 'Dot：<活的名字>' --done-means '<怎样算做完>'`。
2. 每轮结束写一条：`orca bot item comment <n> --text '问 Dot（<id>，<时间>）：… Dot 答：…'`。失败也要写，附上 `error`。
3. 核对过 Dot 的结果，再 `orca bot item done <n>`。

一件活一张卡，多轮对话写在同一张。漏记了，按编号去日志里补；如果 `logFailed` 为 true，用返回的 JSON 和聊天记录核对。

## 没测过

改文件、需要批准的操作、Mac 和 Linux。
