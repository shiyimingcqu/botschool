---
name: ask-dot
description: 直接和主人的 ChatGPT Dot 对话或派活，并拿回它的回答。主人说“问问 Dot”“让 Dot 做”时用。不经过转接员，也不用 Offhand。
---

# 直接和 Dot 对话

> 实验功能。2026-12-30 在 Windows + Codex CLI 0.180.0 + Orca 上实测，结果见仓库的 `试课记录.md`。

## 开始前

- 主人同意你进入他和 Dot 的聊天（屏幕上会看到最近的消息）。
- 那台电脑开着，装了 Codex CLI，并用主人的 ChatGPT 账号登录；主人能用 Dot。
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

返回一行 JSON：`ok`、`id`、`handle`、`reply`、`error`。

## 规矩

- `ok` 是 false 就照 `error` 说，不要编结果。
- 错误写着 nothing was sent，才可以直接重试。写着 not confirmed 或 timed out，先看聊天再说，免得重复派活。
- 双引号、换行、缩进会原样送到；Dot 分几条回答也会收齐。代码里超过一屏宽的长行，取回时会被折成几行。
- 回答超过一屏，脚本会翻页拼完整。出现 `[lines may be missing here]` 说明那里可能缺行，照实说。
- 超时的活，过一阵用 `-FetchId <编号> -Close` 去取结果。它只读不发，不会让 Dot 重做。
- 出现 busy，说明别的 bot 正在和 Dot 说话，过会儿再来。
- Dot 的回答要核对。它说“做完了”不等于做对了。
- 付款、删除、对外发送，要主人亲自确认。
- 不要把密码、密钥、客户资料发给 Dot。

## 记录

每次自动记到那台电脑的 `用户文件夹\dot-log\年-月.jsonl`：谁、什么时候、说了什么、是否发出、Dot 回了什么或为什么失败。同样的话也会留在 ChatGPT 的 Dot 聊天里。

### 记到 Orca 事项卡

主人平时看这里，由你（派活的 bot）来写，脚本不会自动写：

1. 派活前建卡：`orca bot item add --title 'Dot：<活的名字>' --done-means '<怎样算做完>'`。
2. 每轮结束写一条：`orca bot item comment <n> --text '问 Dot（<id>，<时间>）：… Dot 答：…'`。失败也要写，附上 `error`。
3. 核对过 Dot 的结果，再 `orca bot item done <n>`。

一件活一张卡，多轮对话写在同一张。漏记了，就按编号去 `dot-log` 里补。

## 没测过

改文件、需要批准的操作、两个 bot 同时来、Mac 和 Linux。
