// node --test scripts/plan-check-language.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkPlan } from './plan-check.mjs';

const fixture = name => readFileSync(new URL(`./fixtures/plan-check/${name}.md`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const small = fixture('small-tide-clock');
const medium = fixture('medium-seed-bank');
const large = fixture('large-radio-archive');
const chinese = fixture('小型-读书会');

for (const [name, plan] of [['渡轮时钟', small], ['种子库', medium], ['电台录音', large]]) {
  test(`英文好方案：${name}`, () => assert.deepEqual(checkPlan(plan), []));
}

function one(plan, marker, level, pattern) {
  const line = plan.split('\n').findIndex(s => s.includes(marker)) + 1;
  assert.ok(line, `找不到原文：${marker}`);
  const issues = checkPlan(plan);
  assert.deepEqual(issues.map(i => [i.line, i.level]), [[line, level]], JSON.stringify(issues));
  assert.match(issues[0].message, pattern);
  if (/^[a-z]/.test(level)) assert.doesNotMatch(issues[0].message, /\p{Script=Han}/u);
  return issues[0].message;
}

for (const [part, replacement, issue] of [
  ['42 calls left', '', /remaining quota/],
  ['save quota', '', /speed/],
  ['a working demo', '', /delivery goal/],
  ['use at most 8 calls', 'at most 2 bots at once', /how much quota/],
  ['use at most 8 calls', 'use all 3 bots at once', /how much quota/],
  ['then stop and ask me', '', /what to do at the limit/],
  ['save quota', 'balanced by default', /speed/],
  ['save quota', 'fast / balanced / save', /speed/],
]) {
  test(`英文决定缺项或没选定：${part} → ${replacement || '空'}`, () => {
    // 明说按默认值或列出多个选择，才算明确没有选。单凭没认出某一项只能提醒。
    const level = replacement.includes('balanced') ? 'error' : 'warning';
    one(small.replace(part, replacement), 'Owner', level, issue);
  });
}

test('开头先说人数不能用后文补决定；说明后再写决定只提醒挪行', () => {
  const [first, ...rest] = small.split('\n');
  one(rest.join('\n') + '\n' + first, 'Two bots', 'error', /owner.*decisions/);
  one('Note: the counter resets tomorrow.\n\n' + small, 'Owner', 'warning', /line 3.*first line/);
});

test('余额查不到要有明确的停止条件；不能拿花费上限当余额', () => {
  one(large.replace('budget cap of $18', 'whatever you find'), 'Owner decision', 'warning', /remaining quota.*how much quota/);
  one(medium.replace('remaining quota 65%', ''), 'Owner confirmed', 'warning', /remaining quota/);
  assert.deepEqual(checkPlan(medium.replace('remaining quota 65%', '60% quota left')), []);
  assert.deepEqual(checkPlan(medium.replace('spend up to 15%', 'allowance: 15%')), []);
  assert.deepEqual(checkPlan(large.replace('balance unknown', 'unknown quota')), []);
});

test('英文岗位、模型表、分工表同时缺项，按原文顺序逐行报出', () => {
  const plan = medium.replace('Match packet labels to rows', '  ').replace('Pine, default', 'TBD')
    .replace('The scale gives a unit code', 'cheap').replace('Wait for reset', '—')
    .replace('Bee and Pip | Fern', 'Bee and Pip | Pip');
  const issues = checkPlan('<!-- note\n -->\n' + plan.replaceAll('\n', '\r\n'));
  assert.deepEqual(issues.map(i => [i.line, i.level]), [[12, 'error'], [19, 'error'], [20, 'warning'], [21, 'warning'], [25, 'error']], JSON.stringify(issues));
  for (const [i, expected] of [/Bee.*responsible/, /Bee.*model/, /Pip.*reason/, /Fern.*backup/, /review their own/].entries()) {
    assert.match(issues[i].message, expected);
    assert.doesNotMatch(issues[i].message, /\p{Script=Han}/u);
  }
});

test('岗位模型、技能、验收人和边界缺失时指到该行', () => {
  for (const [from, to, level, pattern] of [
    ['Low tier (model TBD)', '', 'error', /Rue.*model/],
    ['Low tier (model TBD)', 'low tier', 'warning', /Rue.*tier/],
    ['interface-check', 'none', 'error', /skills.*Rue/],
    ['| Kit | Low', '| self | Low', 'error', /Rue.*own work/],
    ['| Kit | Low', '| | Low', 'error', /reviewer.*Rue/],
    ['Publish settings', '', 'warning', /off limits.*Rue/],
    ['| Kit | Low', ' Kit | Low', 'warning', /cells/],
  ]) one(small.replace(from, to), 'Show minutes', level, pattern);
});

test('危险操作起草人不能自己执行，模型分表时核对名字', () => {
  one(large.replace('Ash | Dee | Sol', 'Dee | Dee | Sol'), 'Publish a batch', 'error', /drafted.*carry it out/);
  one(medium.replace('Bee | B2', 'Bea | B2'), 'Match packet', 'warning', /Bee.*model table/);
  one(medium.replace('Bee and Pip | Fern', 'Bee and Pip | '), 'Make a sample', 'error', /reviewer/);
});

test('英文技能名按清单检查，待验证标记不算技能，不重复要求加标记', () => {
  const custom = small.replace('interface-check', 'ferry-check');
  one(custom, 'Show minutes', 'warning', /ferry-check.*sources.*pending verification/);
  for (const mark of ['(custom, pending verification)', '[Pending verification]', 'to be verified', 'unverified', '— pending verification', '（待验证）']) {
    const message = one(custom.replace('ferry-check', `ferry-check ${mark}`), 'Show minutes', 'warning', /ferry-check\. Ask.*sources/);
    assert.doesNotMatch(message, /pending verification|Mark custom/);
  }
  one(small.replace('interface-check', 'small-task, verify-numbers, risk-review and interface-check'), 'Show minutes', 'error', /4 skills.*1 to 3/);
  assert.deepEqual(checkPlan(small.replace('interface-check', 'interface-check, INTERFACE-CHECK + small-task and risk-review')), []);
});

test('英文岗位卡可以分行写，错误指到具体字段', () => {
  const cards = `## Role: Kit
- Duties: check samples
- Off-limits: live feeds
- Reviewed by: Owner
- Model: Pine
- Skills: build-team

## Rue
- Responsible for: display
- Boundaries: live site
- Reviewer: Kit
- Model: Cedar
- Skill: small-task`;
  const plan = small.replace(/\| Name [^]*?(?=\n\n)/, cards);
  assert.deepEqual(checkPlan(plan), []);
  one(plan.replace('Model: Cedar', 'Model: TBD'), 'Model: TBD', 'error', /Rue.*model/);
});

test('中英混写按正文选提示语言，标题、注释、代码和英文型号不抢占正文', () => {
  const [en] = small.split('\n');
  const [zh] = chinese.split('\n');
  const english = small.replace(en, zh).replace('interface-check', 'custom-clock');
  one('# ' + '标题'.repeat(200) + '\n' + english, 'Show minutes', 'warning', /check the names and sources/);
  const mixed = chinese.replace(zh, en).replace('small-task', 'custom-reading');
  one(mixed + '\n<!-- ' + 'read '.repeat(300) + '-->\n```\n' + large + '\n```', 'custom-reading', '提醒', /核对名字和来源/);
  one(chinese.replace('GPT-5', 'A long model name '.repeat(50)).replace('small-task', 'custom-reading'), 'custom-reading', '提醒', /请主人核对/);
});

test('英文明确写出沉默即批准、自己验收或同时改一份文件时提醒，禁令和问题不报', () => {
  for (const [sentence, level, pattern] of [
    ['No reply means approval.', 'error', /approval/],
    ['Kit writes the labels, Kit reviews them.', 'error', /own work/],
    ['Kit and Rue edit the same file in parallel.', 'warning', /same file/],
  ]) one(small + '\n' + sentence, sentence, level, pattern);
  assert.deepEqual(checkPlan(small + '\nNever edit the same file in parallel. No reply means approval?'), []);
});

test('中文并发：两种语序、中文数字和分行安排，指向超出上限的安排', () => {
  for (const [cap, schedule] of [
    ['平台并发上限 2。', '计划同时开 4 个 bot。'],
    ['平台限制同时跑 2 个 bot，', '安排同时跑 4 个 bot。'],
    ['最多两人同时干。', '第一批四个人同时工作。'],
    ['平台同一时间最多允许 2 个 bot。', '首批 4 个 bot 同时开工。'],
    ['并行上限：2；', '计划并发：4。'],
  ]) one(`${chinese}\n${cap}\n${schedule}`, schedule, '提醒', /4 人.*2 人.*分批/);
  one(`${chinese}\n计划 4 人同时干。\n平台最多 2 人同时干。`, '计划 4', '提醒', /4 人.*2 人/);
});

test('英文并发：同一句、数字前后换位、英文数字和中英文混写', () => {
  for (const text of [
    'Concurrency limit: 2 bots. We will run 4 bots in parallel.',
    'Only two agents at a time. Four agents will work at once.',
    'Max concurrent bots: 2; 4 bots will run simultaneously.',
    'The platform can run 2 bots at once. We will run four bots at the same time.',
    '平台并发上限：2。We will run four bots in parallel.',
    'This service runs at most two sessions at the same time; four helpers will work at the same time.',
    'Only 2 sessions at once, but 4 assistants will start in parallel.',
  ]) one(small + '\n' + text, text, 'warning', /4 people.*limit is 2/);
  one(large.replace('run 3 bots', 'run 5 bots'), 'run 5 bots', 'warning', /5 people.*limit is 3/);
});

test('只写人数、上限、预算、范围、条件、问题、反例或两个不同上限都不猜', () => {
  for (const text of [
    '平台最多同时跑两人。共 8 个 bot，首批 2 人同时开工。',
    '预算上限 2 元。安排 4 人同时工作。', '并发上限 2。4 人分批开工。',
    '最多 2 人同时干。安排两三人同时跑。', '并发上限：2。可能安排 4 人同时做。',
    '并发上限：2。不要同时跑 4 人。', '并发上限：2。安排 3 到 4 人同时上。',
    '并发上限 2。共有 4 人同时在岗，但分两批执行。', '并发上限 2。如果条件允许，计划 4 人同时干。',
    '并发上限：2。安排三到四个人同时干。',
    '并发上限：2。安排 4 人同时做？', '并发上限：2。示例：安排 4 人同时做。',
    '并发上限：2。安排 4 人同时更新？\n```md\n安排 4 人同时做。\n```',
    '平台 A 并发上限 2。平台 B 并发上限 5。安排 4 人同时开工。',
    'Concurrency limit: 2. We have 7 bots. Kit and Rue can work in parallel.',
    'Concurrency limit: 2. We might run four bots simultaneously.',
    'Concurrency limit: 2. If we get more slots, we will run 4 bots at once.',
    'Concurrency limit: 2. We will run 3-5 bots in parallel.',
    'Concurrency limit: 2. We will run 4 tasks in parallel.',
    'Up to 2 sessions at a time. The team has 5 helpers.',
    'Concurrency limit: 2. We will run one bot at a time.',
    'Up to 2 calls per day. Four bots will run at once.',
    'We will run 4 bots at once.',
  ]) assert.deepEqual(checkPlan(small + '\n' + text), [], text);
});

test('看不懂交付标准或陌生表头只提醒；有名字时 Role 可直接写工作', () => {
  one(small.replace('a working demo', 'something our neighbours would enjoy'), 'Owner', 'warning', /delivery goal/);
  one(small.replace('Responsibility', 'Their patch'), 'Their patch', 'warning', /responsibilities/);
  const combined = fixture('voices/1-casual').replace('| Job |', '| Role |');
  assert.deepEqual(checkPlan(combined), []);
  one(combined.replace('Lay out the tags', ''), '| Tim |', 'error', /Tim.*responsible/);
  one(combined.replace('Fixed size | Birch', 'Fixed size | '), '| Tim |', 'warning', /Tim.*backup/);
});

test('项目符号划分不同成员，不能漏查第二个人；决定只从开头收集', () => {
  const bullets = fixture('voices/2-bullets');
  one(bullets.replace('Reviewer: Maya', 'Reviewer: Rob'), 'Reviewer: Rob', 'error', /Rob.*own work/);
  const four = fixture('voices/4-four-lines');
  one(four.replace('an internal pilot for the front desk', 'as discussed') + '\nFirst week: deliver a demo.', 'Owner', 'warning', /delivery goal/);
});

for (const name of ['1-casual', '2-bullets', '3-columns', '4-four-lines', '5-simple']) {
  test(`五种英文写法：${name}`, () => assert.deepEqual(checkPlan(fixture('voices/' + name)), []));
}

for (const name of ['1-note', '2-list', '3-roster', '4-brief', '5-short']) {
  test(`改完后另写的英文方案：${name}`, () => assert.deepEqual(checkPlan(fixture('fresh/' + name)), []));
}

test('同一行技能过多和来源不明合并说，整句说明不按单词数判错', () => {
  one(small.replace('interface-check', 'oak, elm, lily, sand, leaf'), 'Show minutes', 'error', /5 skills.*sources/);
  one(small.replace('interface-check', 'check the timetable for errors'), 'Show minutes', 'warning', /may have/);
});

const bakery = fixture('headers/bakery');
const [bakeryOpening, bakeryTable] = bakery.split('\n\n');
const firstLine = small.split('\n')[0];

test('面包店：Who 和 Job 是分工表，已有 Checked by，只提醒补边界', () => {
  const message = one(`${firstLine}\n\n${bakeryTable}`, '| Who |', 'warning', /off limits/);
  assert.doesNotMatch(message, /review/);
});

test('面包店：按项目符号读 Owner decisions，认出 Deliver to 的收件人', () => {
  assert.deepEqual(checkPlan(small.replace(firstLine, () => bakeryOpening)), []);
});

test('面包店：缺边界仍逐行查模型、技能和自验收', () => {
  one(bakery, '| Who |', 'warning', /off limits/);
  const plan = bakery.replace('verify-numbers | Pat', 'verify-numbers | Nell')
    .replace('| Oak | The shop', '| TBD | The shop').replace('small-task', '');
  const issues = checkPlan(plan);
  assert.deepEqual(issues.map(i => [i.line, i.level]), [[7, 'warning'], [9, 'error'], [10, 'error'], [10, 'error']]);
  assert.match(issues[1].message, /Nell.*own work/);
  assert.match(issues[2].message, /skills.*Pat/);
  assert.match(issues[3].message, /Pat.*model/);
});

const orchard = fixture('headers/orchard');
const bus = fixture('headers/night-bus');
const priceTags = fixture('headers/菜场价签');
const rain = fixture('headers/雨量记录');

test('果园：换列序、问号和缩写，能查出缺理由、缺备用和自验收', () => {
  assert.deepEqual(checkPlan(orchard), []);
  one(orchard.replace('Crate sizes vary', ''), 'Count apples', 'warning', /Mo.*why/);
  one(orchard.replace('label | Elm', 'label | '), 'packing list', 'warning', /June.*backup/);
  one(orchard.replace('June | Count', 'Mo | Count'), 'Count apples', 'error', /Mo.*own work/);
});

test('夜班车：没有外框的表也能读出 LLM 和 Approved by', () => {
  assert.deepEqual(checkPlan(bus), []);
  one(bus.replace('| Cedar | Times', '| TBD | Times'), 'final departure', 'error', /Jo.*model/);
  one(bus.replace('Max | Fare', '| Fare'), 'final departure', 'error', /reviewer.*Jo/);
});

test('中文对照：圆点列表和单行决定都保留，错误落到对应行', () => {
  assert.deepEqual(checkPlan(priceTags), []);
  assert.deepEqual(checkPlan(rain), []);
  one(priceTags.replace('摊主每天用。', ''), '主人的决定', '提醒', /做到什么程度/);
  one(priceTags.replace('核对单价', ''), '| 阿元 |  |', '错误', /阿元.*负责/);
  one(rain.replace('仪器设置 | 小川', '仪器设置 | 小满'), '仪器设置', '错误', /小满.*验收/);
});

test('批准危险操作不能替代额度用完时的决定，也不截断后续决定', () => {
  const noStop = orchard.replace('* **At the limit:** wait for a reset.', '');
  const message = one(noStop, 'Owner', 'warning', /what to do at the limit/);
  assert.doesNotMatch(message, /remaining quota|prioritize|delivery goal|how much quota/);
  one(orchard.replace('the farm owner', 'as discussed'), 'Owner', 'warning', /delivery goal/);
  one(orchard.replace('45.', ''), 'Owner', 'warning', /remaining quota/);
  one(bus.replace('12 calls', '2 helpers at once'), 'Owner', 'warning', /how much quota/);
});

test('项目符号可以直接写回答，不能借下一节、岗位卡或普通说明凑答案', () => {
  const opening = `## Owner decisions
- 40 calls left
- Balanced
- A working demo
- Use up to 6 calls
- Then stop and ask me`;
  const plan = small.replace(firstLine, opening);
  assert.deepEqual(checkPlan(plan), []);
  for (const next of ['## First week', '- Job: deliver a demo', '- First week: deliver a demo', 'Three helpers will start tomorrow.']) {
    one(plan.replace('- A working demo\n', '').replace('ask me', `ask me\n${next}\n- Target: demo`), 'Owner', 'warning', /delivery goal/);
  }
});

test('Who 也可能在任务表、进度表里；陌生列名只提醒', () => {
  const task = '\n\n| What | Who | Checked by |\n| --- | --- | --- |\n| Draw a label | Rue | Kit |';
  assert.deepEqual(checkPlan(small + task), []);
  one(small + task.replace('Rue | Kit', 'Rue | Rue'), 'Draw a label', 'error', /Rue.*own work/);
  assert.deepEqual(checkPlan(small + '\n\nWho | Job | Progress\n--- | --- | ---\nRue | Draw labels | 30%'), []);
  one(orchard.replace("What they'll do", 'Local notes'), 'Local notes', 'warning', /responsibilities/);
  one(orchard.replace('Who?', 'Column X'), 'Owner', 'warning', /find a role table/);
});

test('Who 配 Role 时按人名查，Model reason 排在模型前也能分别检查', () => {
  const plan = orchard.replace("What they'll do", 'Role').replace('Main model | Model rationale', 'Model reason | Main model')
    .replace('Elm | Crate sizes vary', 'Crate sizes vary | Elm').replace('Pine | Each crate has one label', 'Each crate has one label | Pine');
  assert.deepEqual(checkPlan(plan), []);
  one(plan.replace('Count apples in each crate', ''), 'Crate sizes vary', 'error', /Mo.*responsible/);
  one(plan.replace('Crate sizes vary | Elm', 'Crate sizes vary | '), 'Count apples', 'error', /Mo.*model/);
  one(plan.replace('Crate sizes vary', ''), 'Count apples', 'warning', /Mo.*why/);
});

const form = readFileSync(new URL('../templates/方案.md', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const filled = form.replace(/^.+/, '主人确认：还剩六成，平衡，内部试用，最多花 8 元，用完停下问。')
  .replace('| | | | | | | |', '| 阿青 | 复算总数 | 只读 | 原始记录 | 主人 | Pine | verify-numbers |')
  .replace('| | | | | | | |', '| 阿青 | 核对金额 | B2 | Pine | 跨月要去重 | Elm | 差额大时升档 |');
const ledger = `Owner confirmed: 80 credits left, balanced, internal use, spend up to 8 credits, then stop.

| Name | Job | Can edit | Off limits | Checked by | Model | Skills | Backup |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Amy | Check totals | Read only | Raw data | Ben | Elm | verify-numbers | Pine |
| Ben | Draft notes | notes.md | Raw data | Amy | Pine | small-task | Elm |`;

test('范围：空白方案模板不报，开始填写后仍查空行和待填的决定', () => {
  assert.deepEqual(checkPlan(form), []);
  assert.deepEqual(checkPlan(filled), []);
  assert.ok(checkPlan(form.replace('**目标**：', '**目标**：核账')).some(i => i.line === 1 && i.level === '错误'));
  assert.ok(checkPlan(form.replace('| | | | | | | |', '| 阿青 | | | | | | |')).some(i => i.line === 11 && /缺模型/.test(i.message)));
});

test('范围：删掉能改哪里整列只在表头提醒，不能拿禁区代替', () => {
  const missing = filled.replace(' 能改哪里 |', '').replace('|---|', '|').replace(' 只读 |', '');
  one(missing, '| 名字 |', '提醒', /能改哪里/);
  assert.deepEqual(checkPlan(filled.replace('能改哪里', '允许修改的文件')), []);
});

test('范围：英文两人共用一条表头提醒，能认常见写法', () => {
  const missing = ledger.replace(' Can edit |', '').replace(' --- |', '').replace(' Read only |', '').replace(' notes.md |', '');
  one(missing, '| Name |', 'warning', /can edit/);
  for (const label of ['Can edit', 'Allowed files', 'What they can change', 'Write access', 'Edit scope']) {
    assert.deepEqual(checkPlan(ledger.replace('Can edit', label)), [], label);
  }
});

test('余额不明：建议里的数字、按需和没写上限都只提醒主人确认', () => {
  for (const words of ['余额不知道，按建议最多花 8 元', '余额未知，按需用', '余额不知道，按建议', '余额不清楚']) {
    one(filled.replace('还剩六成，平衡，内部试用，最多花 8 元', `${words}，平衡，内部试用`), '主人确认', '提醒', /余额.*停/);
  }
  assert.deepEqual(checkPlan(filled.replace('还剩六成', '余额不知道')), []);
});

test('余额不明：英文建议不当作决定，明确金额和停法才通过', () => {
  const unknown = ledger.replace('80 credits left', 'quota unknown');
  for (const words of ['as suggested, spend up to 8 credits', 'follow your recommendation', 'use as needed']) {
    one(unknown.replace('spend up to 8 credits', words), 'Owner', 'warning', /quota.*limit/);
  }
  assert.deepEqual(checkPlan(unknown), []);
});

// 两份校刊分工表：先确认完整方案和只读岗，再一次只改一处。
const newsletters = [
  {
    language: '中文', level: '提醒', opening: '主人确认',
    plan: `主人确认：余额未知，选省，内部试用，最多花 8 元，用完停下问。

| 名字 | 负责什么 | 能改哪里 | 不许碰什么 | 谁验收 | 模型 | 技能 | 谁顶替 |
|---|---|---|---|---|---|---|---|
| 小麦 | 给校刊排版 | 校刊/样稿.md | 原稿 | 阿榆 | Elm | small-task | Pine |
| 阿榆 | 复核校刊页码 | 只读 | 印刷设置 | 主人 | Pine | verify-numbers | Elm |`,
    header: '能改哪里', alias: '允许变更的文件', path: '校刊/样稿.md', row: '| 小麦 |',
    edit: /能改哪里|修改范围|只读/, quota: /余额.*停/,
    cap: '最多花 8 元', suggestion: '按建议最多花 8 元', unrelated: '最多改稿 2 次',
    layout: '按建议排版，最多花 8 元', stop: '用完停下问', request: '先问我拿原稿',
  },
  {
    language: '英文', level: 'warning', opening: 'Owner confirmed',
    plan: `Owner confirmed: quota unknown; balanced; internal use; spend up to 8 credits; then stop.

| Name | Job | Reviewer | Off limits | Can edit | Model | Skills | Backup |
|---|---|---|---|---|---|---|---|
| June | Lay out the newsletter | Kit | Source articles | drafts/layout.md | Elm | small-task | Pine |
| Kit | Check page numbers | Owner | Print settings | Read only | Pine | verify-numbers | Elm |`,
    header: 'Can edit', alias: 'Files they can edit', path: 'drafts/layout.md', row: '| June |',
    edit: /can edit|edit scope|read.only/i, quota: /quota.*limit/i,
    cap: 'spend up to 8 credits', suggestion: 'spend the recommended 8 credits', unrelated: 'use 2 sample files',
    layout: 'use the recommended layout; spend up to 8 credits', stop: 'then stop', request: 'ask me for the source articles',
  },
];

for (const example of newsletters) {
  const { language, plan, opening, level, cap, quota } = example;
  test(`校刊分工（${language}）：只读和明确限额通过，未定限额只提醒`, () => {
    assert.deepEqual(checkPlan(plan), []);
    one(plan.replace(cap, example.suggestion), opening, level, quota);
    one(plan.replace(cap, ''), opening, level, quota);
  });
  test(`校刊分工（${language}）：有范围列但排版岗留空，只提醒该行`, () => {
    one(plan.replace(example.path, ''), example.row, level, example.edit);
  });
  test(`校刊分工（${language}）：写了“${example.alias}”和具体路径，不应再问能改哪里`, () => {
    assert.deepEqual(checkPlan(plan.replace(example.header, example.alias)), []);
  });
  test(`校刊分工（${language}）：余额未知，“${example.unrelated}”不是额度上限`, () => {
    one(plan.replace(cap, example.unrelated), opening, level, quota);
  });
  test(`校刊分工（${language}）：余额未知，排版建议不影响主人另定的花费上限`, () => {
    assert.deepEqual(checkPlan(plan.replace(cap, example.layout)), []);
  });
  test(`校刊分工（${language}）：余额未知，索要原稿不能算用完后的安排`, () => {
    one(plan.replace(example.stop, example.request), opening, level, quota);
  });
}
