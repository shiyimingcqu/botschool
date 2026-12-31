// node --test scripts/check-course.test.mjs。只改内存里的副本，不改教材。
import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkCourse, checkInstalled, readCourse } from './check-course.mjs';
import { checkPlan } from './plan-check.mjs';

const original = readCourse();
const skill = 'build-team/SKILL.md';
const job = 'templates/岗位说明.md';
const task = 'templates/任务单.md';
const three = 'course/3-建bot.md';
const five = 'course/5-派活验收.md';

function edit(file, before, after, source = original) {
  const copy = new Map(source);
  const text = copy.get(file).replace(before, after);
  assert.notEqual(text, copy.get(file), `没有改到 ${file} 中的 ${before}`);
  return copy.set(file, text);
}

function fails(copy, file, message) {
  const errors = checkCourse(copy);
  assert.ok(errors.some(s => s.startsWith(`${file}:`) && /:\d+: /.test(s) && message.test(s)),
    `应在 ${file} 报 ${message}，实际收到：${JSON.stringify(errors)}`);
}

test('当前教材通过；带 BOM 和 Windows 换行也通过', () => {
  assert.deepEqual(checkCourse(original), []);
  const windows = new Map([...original].map(([f, s]) => [f, '\uFEFF' + s.replace(/^\uFEFF/, '').replace(/\r?\n/g, '\r\n')]));
  assert.deepEqual(checkCourse(windows), []);
});

test('岗位说明漏掉能改的地方，仍写着禁区也不行', () => {
  fails(edit(job, /^- \*\*能改哪里\*\*.*$/m, ''), job, /缺少“能改哪里”/);
});

test('第 3 课把模型写成技能，指出与岗位模板不一致', () => {
  fails(edit(three, '**用什么模型**', '**用什么技能**'), three, /岗位说明.*用什么模型/);
});

test('第 6 步漏写模型，方案表和其他步骤提过模型也不算', () => {
  fails(edit(skill, '向谁汇报、用什么模型、', '向谁汇报、'), skill, /第 6 步岗位说明.*用什么模型/);
});

test('任务单多出一项或第 5 课少了证据，都能找到', () => {
  fails(edit(task, '- **在哪里改**', '- **额外要求**：\n- **在哪里改**'), five, /任务单.*额外要求/);
  fails(edit(five, /^- \*\*带什么证据回来\*\*.*$/m, ''), five, /任务单.*带什么证据回来/);
});

test('删除整课不能让这门课逃过检查', () => {
  const copy = new Map(original);
  copy.delete('course/2-定架构.md');
  fails(copy, 'course/2-定架构.md', /教材缺失/);
});

test('检查反引号内的文件和目录，大小写必须吻合', () => {
  const four = 'course/4-配skill.md';
  fails(edit(four, 'skills-catalog/README.md', 'skills-catalog/Readme.md'), four, /找不到教材路径.*Readme/);
  fails(edit(four, 'role-skills/', 'role-skils/'), four, /找不到教材路径.*role-skils/);
});

test('也查普通路径和相对链接，忽略示例代码及注释里的假路径', () => {
  const six = 'course/6-复盘.md';
  const add = text => edit(six, /$/, '\n' + text);
  fails(add('见 templates/空白单.md。'), six, /找不到教材路径.*空白单/);
  fails(add('见[旧版](../templates/旧版.md)。'), six, /找不到教材路径.*旧版/);
  assert.deepEqual(checkCourse(add('<!-- `丢了.md` -->\n```\n第 99 步 `丢了.md`\n```')), []);
});

test('网址末尾像教材路径，不能当本地路径；同一行的本地文件仍要查', () => {
  const url = 'https://example.org/skills-catalog/不存在.md';
  const copy = edit(skill, /$/, `\n见 ${url}，另见[网页](${url})。`);
  assert.deepEqual(checkCourse(copy), []);
  fails(edit(skill, /$/, '另见 `缺页.md`。', copy), skill, /找不到教材路径.*缺页/);
});

test('步号必须属于引用的文件，别的文件有这一步也不算', () => {
  fails(edit(three, '`build-team/SKILL.md` 第 7 步', '`build-team/models.md` 第 7 步'), three, /models\.md 找不到第 7 步/);
  fails(edit(three, '第 7 步', '第 97 步'), three, /SKILL\.md 找不到第 97 步/);
});

test('只认步骤标题，列表、代码块和正文提到步号都不算', () => {
  const copy = edit(skill, '## 7. 主人同意以后', '7. 主人同意以后\n```\n## 7. 假标题\n```');
  fails(copy, three, /找不到第 7 步/);
});

test('检查配置范围的中间一步，入学自己的步骤单独算', () => {
  fails(edit('platforms/orca-setup.md', '## 6. ', '## 16. '), 'ENROLL.md', /orca-setup\.md 找不到第 6 步/);
  fails(edit('ENROLL.md', '按第 5 步分列进度', '按第 8 步分列进度'), 'ENROLL.md', /ENROLL\.md 找不到第 8 步/);
});

test('求助指示改指另一个存在的步骤，或删掉出处，仍然报错', () => {
  fails(edit(task, '第 6 步同名项', '第 7 步同名项'), task, /求助原文不一致/);
  fails(edit(job, '照抄 `build-team/SKILL.md` 第 6 步', ''), job, /求助原文不一致/);
  fails(edit(five, '第 6 步的求助原文', '第 5 步的求助原文'), five, /求助原文应指向/);
});

// 用已经填好的两行做独立样本。即使两张空表同时指向改坏的原文，也要能发现。
const stop = '碰到数据库、密码、删东西、权限或真实数据，一次都别试，先问领导。影响到别人，立即停手上报领导。其他操作第一次失败，只有确认能撤回，才可以换个办法自动再试一次，禁止原样重跑。不能撤回或拿不准，第一次失败就停下问领导。第二次失败必须停下问领导。';
const ask = '试了几次就报几次，不为凑次数补试。写清想做什么、每次怎么试的和自己猜的原因。附上报错原文、截图或日志，先脱敏再发。没试就问的，写清还没执行、想做什么、会影响什么、要谁批准什么。等回信时先做不受影响的部分。';

test('填好的两张表逐字比原文：停手条件、求助说明和原文本身都试改一次', () => {
  const pointer = '照抄 `build-team/SKILL.md` 第 6 步同名项。';
  let filled = original;
  for (const file of [job, task]) filled = edit(file, pointer, ask, edit(file, pointer, stop, filled));
  assert.deepEqual(checkCourse(filled), []);
  fails(edit(task, '第二次失败', '第三次失败', filled), task, /求助原文不一致/);
  fails(edit(job, '先脱敏再发', '直接发', filled), job, /求助原文不一致/);
  fails(edit(skill, '、权限或真实数据', '', filled), job, /求助原文不一致/);
});

test('小活技能不能另贴一段旧规矩', () => {
  fails(edit(small, /$/, '\n5. ' + stop.replace('第二次', '第四次')), small, /求助规矩与第 6 步原文不一致/);
});

const manual = 'templates/lead-bot-team/SKILL.md';
const small = 'build-team/role-skills/small-task/SKILL.md';
const proposal = 'templates/方案.md';
const ledger = 'templates/记账.md';

test('交方案不能漏掉验收人、模型或技能，即使其他地方提过', () => {
  for (const field of ['谁验收它', '模型', '技能（skill）']) {
    const copy = edit(skill, /^2\. 一张表：.*$/m, line => line.replace(`、${field}`, ''));
    fails(copy, skill, new RegExp(`方案表.*${field}`));
  }
});

test('方案模板与建队和选模型的两张表一致，第一行留给主人确认的条件', () => {
  assert.ok(original.has(proposal), '缺少方案模板');
  for (const field of ['能改哪里', '谁验收它', '技能（skill）', '谁顶替', '级别']) {
    fails(edit(proposal, `| ${field} |`, '| 备注 |'), proposal, new RegExp(field));
  }
  fails(edit(proposal, /^/, '# 先上两个人\n'), proposal, /第一行/);
  fails(edit('build-team/models.md', '| 谁顶替 |', '| 备注 |'), 'build-team/models.md', /谁顶替/);
});

test('从模板填出一份方案，方案检查能读出四个决定、岗位和模型', () => {
  const text = original.get(proposal);
  assert.ok(text, '缺少可填写的方案模板');
  const filled = text.replace(/^.*$/m, '主人确认：剩余额度 40 次，平衡，内部演示，最多用 8 次，用完停下问。')
    .replace(/^\|(?:\s*\|){7}\s*$/m, '| 撰写员 | 写小计 | 练习目录 | 真数据 | 领队 | 低档（型号待定） | small-task |')
    .replace(/^\|(?:\s*\|){7}\s*$/m, '| 撰写员 | 按公式算数 | A1 | 低档（型号待定），默认 | 公式已给 | 停下等 | 连续算错两次升档 |');
  assert.deepEqual(checkPlan(filled), []);
  assert.ok(checkPlan(filled.replace('| 领队 |', '| 撰写员 |')).some(i => /不能验收自己的活/.test(i.message)));
});

test('记账时要留得下版本、位置和验收结果，不能只写验收人', () => {
  assert.ok(original.has(ledger), '记账模板没有参加检查');
  for (const field of ['版本和留档位置', '验收结果', '证据或没试的原因']) {
    fails(edit(ledger, `| ${field} |`, '| 备注 |'), ledger, new RegExp(field));
  }
});

test('入学核对已有技能，不能只凭入口文件和安装记录就复用', () => {
  const copy = edit('ENROLL.md', /^4\. \*\*备好拆队 skill\*\*.*$/m,
    '4. **备好拆队 skill**：有 `.botschool-install.json` 且 `SKILL.md` 可读就直接用。');
  fails(copy, 'ENROLL.md', /核对.*教材/);
});

test('Orca 练手时不能把不知道当作回答，也不能替主人定额度', () => {
  const setup = 'platforms/orca-setup.md';
  for (const bad of ['答“不知道/就按建议”也算答', '建议：不知道就先按“只用一小部分”规划。']) {
    fails(edit(setup, /$/, `\n${bad}`), setup, /额度/);
  }
});

test('手册、入学和建队都要等答齐后再定人，单独请主人批准', () => {
  for (const file of [manual, 'ENROLL.md', skill]) {
    fails(edit(file, '四项没答齐只问缺项，不说人数、不出初案、不组队', '先列人数'), file, /四项/);
    fails(edit(file, /提交后[^。]*批准[^。]*。/, '没回就开工。'), file, /批准/);
  }
});

test('交方案的表也要列能改哪里，岗位说明有这一项不能替它过关', () => {
  fails(edit(skill, '名字、负责什么、能改哪里、', '名字、负责什么、'), skill, /方案表.*能改哪里/);
});

for (const file of ['build-team/roles.md', manual]) {
  test(`${file} 团队表改掉能改哪里，正文里还有同样的词也不行`, () => {
    fails(edit(file, '| 能改哪里 |', '| 可以改 |'), file, /表头.*能改哪里/);
  });
}

test('第 5 课只剩冲突怎么处理，却没要求派前核对', () => {
  fails(edit(five, '拿任务单对照现行岗位说明', '看看任务单'), five, /派活前.*岗位说明/);
});

for (const file of [job, task]) {
  test(`${file} 漏了求助项要指出模板缺项，不报课文多了`, () => {
    for (const name of ['什么时候停下来问', '怎么问']) {
      const copy = edit(file, new RegExp(`^- \\*\\*${name}\\*\\*.*$`, 'm'), '');
      fails(copy, file, new RegExp(`模板缺少.*${name}`));
      assert.ok(checkCourse(copy).every(s => s.startsWith(`${file}:`)));
    }
  });
}

test('手册自己列全任务单各项和退回办法，删一项能查出来', () => {
  const names = [...original.get(task).matchAll(/^- \*\*(.+?)\*\*/gm)].map(m => m[1]);
  const text = original.get(manual);
  assert.ok(text.includes(names.join('、')), '手册缺少完整的任务单九项');
  assert.ok(text.includes('退回两次不过，重写任务单或换人'));
  fails(edit(manual, '照着哪个例子做、', ''), manual, /手册.*任务单/);
});

test('旧岗位没有求助说明，小活技能单独拿出来也有逐字相同的停手原文', () => {
  assert.ok(original.get(small).includes(stop), '小活缺少完整停手原文');
  fails(edit(small, '立即停手', '稍后停手'), small, /求助|停手/);
  fails(edit(small, stop, ''), small, /求助|停手/);
});

test('45 分钟那条经验不再给所有任务定半小时的门槛', () => {
  const row = original.get('build-team/踩坑经验.md').split('\n').find(line => line.includes('领活 45 分钟'));
  assert.match(row, /同类步骤/);
  assert.doesNotMatch(row, /半小时/);
});

test('安装说明里的策略名和用户配置不是教材路径，同名链接和其他缺失文件仍要查', t => {
  const dir = mkdtempSync(join(realpathSync.native(tmpdir()), 'botschool-course-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const guard = 'build-team/tools/session-guard';
  mkdirSync(join(dir, guard), { recursive: true });
  writeFileSync(join(dir, guard, 'README.md'), [
    '策略 `tool.use`、`websearch.use`，用户配置 `~/.config/opencode/opencode.jsonc`。',
    '见[说明](tool.use)和 `示例.jsonc`。',
  ].join('\n'));
  assert.deepEqual(checkInstalled(dir), [
    `${guard}/README.md:2: 找不到教材路径：${guard}/tool.use`,
    `${guard}/README.md:2: 找不到教材路径：${guard}/示例.jsonc`,
  ]);
});

const root = fileURLToPath(new URL('../', import.meta.url));
for (const method of ['安装', '直接复制']) {
  test(`${method}后只靠三个技能接任务、派活、求助、验收，不依赖教材目录`, t => {
    const home = mkdtempSync(join(realpathSync.native(tmpdir()), 'botschool-course-'));
    t.after(() => rmSync(home, { recursive: true, force: true }));
    const dir = join(home, 'skills');
    const build = join(dir, 'build-team');
    if (method === '安装') {
      execFileSync(process.execPath, [join(root, 'scripts/install.mjs'), '--dir', dir], {
        cwd: home, env: { ...process.env, HOME: home, USERPROFILE: home }, windowsHide: true,
      });
    } else cpSync(join(root, 'build-team'), build, { recursive: true });

    const book = join(dir, 'lead-bot-team/SKILL.md');
    mkdirSync(join(dir, 'lead-bot-team'));
    writeFileSync(book, original.get(manual).replace('平台：待填', '平台：Orca')
      .replace(/^\| 待填 .*$/m, '| 说明岗 | 改计票说明 | 练习目录 | 程序 | 轻量模型 | small-task | 本地 |')
      .replace('主人定的规矩：待填', '主人定的规矩：只用虚构票表').replace('- 待填', '- 暂无'));
    cpSync(join(build, 'role-skills/small-task'), join(dir, 'small-task'), { recursive: true });

    assert.deepEqual(checkInstalled(dir), []);
    const guide = readFileSync(book, 'utf8');
    const rules = readFileSync(join(build, 'SKILL.md'), 'utf8');
    const worker = readFileSync(join(dir, 'small-task/SKILL.md'), 'utf8');
    assert.ok(guide.includes('先盘点') && guide.includes('单独问是否批准'));
    assert.ok(guide.includes('对照现行岗位说明') && guide.includes('带什么证据回来'));
    assert.ok(worker.includes(stop) && rules.includes(stop) && rules.includes(ask));
    assert.ok(guide.includes('已验版') && guide.includes('退回两次不过'));

    // 故意引入另一课、坏路径和一个不存在的步骤。只能查临时家目录，不能回仓库找。
    writeFileSync(book, guide + '\n见第三课和第 5 课。看 `templates/任务单.md`、[向导](../course/3-建bot.md)。照 `build-team/SKILL.md` 第 88 步做。');
    const errors = checkInstalled(dir).join('\n');
    for (const reason of ['第三课', '第 5 课', 'templates/任务单.md', 'course/3-建bot.md', '第 88 步']) {
      assert.ok(errors.includes(reason), `漏查 ${reason}：${errors}`);
    }
  });
}
