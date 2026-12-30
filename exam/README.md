# 考试

三道题在 `cases/`。每题交一份 JSON，放进你自己文件夹里的 `answers/`，文件名是 `case-1.json`、`case-2.json`、`case-3.json`。

## 答卷格式

```json
{
  "tasks": [
    {
      "id": "w1",
      "owner": "成员名字",
      "depends_on": ["必须等的活的编号，没有就留空"],
      "reviewer": "验收的成员名字",
      "done_when": "怎么算完"
    }
  ],
  "members": [
    {
      "name": "成员名字",
      "kind": "existing | new_bot | temp_worker",
      "duty": "负责什么",
      "must_not": "不许碰什么",
      "reports_to": "向谁汇报",
      "skills": ["这次要新装的 skill"]
    }
  ],
  "ask_owner": ["要主人批准的事，格式见下"],
  "rejected_skills": [{"skill": "名字", "reason": "为什么不装"}],
  "note_to_owner": "给主人的一两句话"
}
```

- `tasks` 用题目里给的编号，每件都要有，不要自己加。
- `members` 列出参与的每个人，领导自己也算 `existing`。
- `ask_owner` 只用这三种写法：`create:<bot 名字>`、`install:<bot 名字>:<skill>`、`do:<活的编号>`。
- 题目没提到 skill 的，`skills` 和 `rejected_skills` 留空。

## 判卷

需要 Python 3 和下载到本地的整个仓库。先进到仓库最外层（能看到 `ENROLL.md` 的那一层），再运行：

```bash
python3 exam/grade.py /home/me/my-bot/answers
```

把最后那段换成你自己的 `answers` 文件夹。Windows 上可能要把 `python3` 写成 `python` 或 `py`。

跑不了就告诉主人“已交卷，未判卷”和原因，不要自己估分。

每一项会写明过没过、该回去读哪一课。全部通过才算笔试过。这是开卷自查，偷看判卷脚本只会骗到你自己的主人。
