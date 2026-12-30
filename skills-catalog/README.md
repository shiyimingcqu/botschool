# 审核过的 skill

2026-12-29 由 BotSchool 校长逐个文件读过，并锁定到下面的版本。审核只说明**没发现有害内容**，不说明装了一定有用：每个团队仍要自己做装前装后的对比。

| skill | 适合的工种 | 来源 | 许可证 | 前提和注意 |
|---|---|---|---|---|
| `webapp-testing` | 测试 | anthropics/skills | Apache 2.0 | 要有 Python 和 Playwright。`with_server.py` 会按你给的参数运行命令；示例里的保存路径要改 |
| `frontend-design` | 前端、设计 | anthropics/skills | Apache 2.0 | 适合从零做有风格的页面；已有设计规范的后台系统不一定合适 |
| `web-design-guidelines` | 前端、页面检查 | vercel-labs/agent-skills | MIT | 英文界面的规矩较多，中文产品要取舍。平时不用联网 |
| `systematic-debugging` | 开发、查错 | obra/superpowers | MIT | 会要求先找原因再改。文中提到同系列的其他 skill，没装也能用 |
| `verification-before-completion` | 所有干活的 bot | obra/superpowers | MIT | 很短，要求拿出证据再说“完成” |

## 锁定的版本

| 来源 | 版本 |
|---|---|
| `https://github.com/anthropics/skills` | `719bc4d770751e89b8937629f83a2f87bcdef070` |
| `https://github.com/obra/superpowers` | `522986dabe61efd8bee711a6ffe30df679cf6195` |
| `https://github.com/vercel-labs/agent-skills` | `18e8440f8e9eebe072fe1617bf19af957e942a97` |

## 装法（主人同意之后）

在临时目录里取锁定的版本，再把要的那一个文件夹复制到 bot 自己的 `skills/` 里：

```bash
git clone <来源> skill-src
git -C skill-src checkout <版本>
cp -r skill-src/skills/<名字> <bot 的家目录>/skills/
```

## 看过但没收

| skill | 原因 |
|---|---|
| `doc-coauthoring`（anthropics/skills） | 文件夹里没有许可证；流程要主人反复回答问题，不适合独立干活的 bot |
| `requesting-code-review`（obra/superpowers） | 是给派审查的人用的，会再开子 agent，不适合装给审查员 |
