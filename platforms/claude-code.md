# Claude Code

这里的手下是子 agent：每次派活都是新的，不会自己长期在岗。

- **定义手下**：项目里的 `.claude/agents/<名字>.md`
- **配 skill**：在那份文件开头写 `skills:` 列表，内容会预先装进它的对话。没列出的 skill 它仍可能用到；要禁止，就不给它 `Skill` 工具。
- 文档：<https://code.claude.com/docs/en/sub-agents>
