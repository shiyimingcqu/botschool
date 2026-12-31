// node --test scripts/plan-check.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkPlan } from './plan-check.mjs';

const scripts = fileURLToPath(new URL('./', import.meta.url));
const fixture = title => readFileSync(join(scripts, 'fixtures/plan-check', title + '.md'), 'utf8');

// 先按建队手册定预期，再写六份不同的方案。每条都核对原文位置，不靠总数蒙对。
const plans = {
  '小型-读书会': [], // 明说反对自写自验
  '小型-车贴': [
    ['最多同时', '错误', /能用多少/], // 并发上限不是额度
    ['画版｜', '错误', /缺模型/],
    ['试印一张', '错误', /谁来验收/],
  ],
  '中型-排练室': [], // 自查后由另一个人终验
  '中型-借书证': [
    ['| 阿优 |', '错误', /阿优.*负责/],
    ['拼出借阅页', '错误', /验收自己的活/], // 两人做，其中一人验
    ['不回就开工', '错误', /明确批准/], // 同一行另有一条禁令
  ],
  '大型-巡展': [], // 岗位和模型分表，先列模型；用钱上限写作“本次限”
  '大型-补贴': [
    ['| 青禾 |', '错误', /4 个技能/],
    ['| 审数 | C3', '提醒', /顶替/],
    ['发放补贴', '错误', /起草.*执行/],
  ],
};

for (const [title, expected] of Object.entries(plans)) {
  test(`复查方案：${title}`, () => {
    const plan = fixture(title);
    const issues = checkPlan(plan);
    const lines = plan.split('\n');
    const targets = expected.map(([marker, level]) => {
      const index = lines.findIndex(line => line.includes(marker));
      assert.notEqual(index, -1, `找不到原文：${marker}`);
      return [index + 1, level];
    });
    assert.deepEqual(issues.map(i => [i.line, i.level]), targets, JSON.stringify(issues));
    issues.forEach((issue, i) => assert.match(issue.message, expected[i][2]));
  });
}

const menu = `主人确认：还剩六成，选省，能展示就行，最多用一成，用完先停下来问。
菜单改版只要两个 bot。小禾做手机菜单，阿乔对照店里的价目表验收。发给客人前请主人点头。
| 名字 | 负责什么 | 不许碰什么 | 谁验收它 | 模型 | 技能（skill） | 能改哪里 |
|---|---|---|---|---|---|---|
| 阿乔 | 定试菜范围、逐项对价格 | 不改页面 | 主人 | GPT-5 | build-team、verify-numbers | 试菜单 |
| 小禾 | 做点单页，标清冷热和加料价 | 收款接口 | 阿乔 | Sonnet 4 | \`interface-check\` | 点单页 |

| 岗位 | 最常做的活 | 级别 | 首选模型和强度 | 为什么 | 谁顶替 | 什么情况升档 / 降档 |
|---|---|---|---|---|---|---|
| 阿乔 | 选菜、核价、对比两版 | B3 | GPT-5 高 | 错一行会带错整列 | Sonnet 4 | 只核一项时用默认 |
| 小禾 | 排版、接假数据、改字号 | A1 | Sonnet 4 默认 | 有现成样式 | GPT-5 | 连续返工两次再升 |
同一时间只改一页，不另设测试岗。假设先用旧照片，第一周先试最长的菜名。
是否批准这份方案开工？`;

const invoices = `# 诊所月末对账
**主人确认的条件**：额度没问题（剩 80%） / 平衡 / 自己人日常用 / 本次可用 25%，耗尽等重置。
三个 bot，核账和写脚本得分开。阿明拆单，阿明二号写，阿青查。真账要等主人批准才看。
成员 | 工作内容 | 复核人 | 边界 | 已装 skill | 用什么模型 | 可改范围
:--- | :--- | :--- | ---: | :---: | --- | ---
阿明 | 分配核对范围 | 主人 | 不读病历 | 本 skill | GPT-5 | 分工单
阿明二号 | 合并票据和退款 | 阿明 | 只看假数据 | [systematic-debugging](https://example.org/a) | Sonnet 4 | 汇总脚本
阿青 | 手算退款和结余 | 阿明二号 | 不改脚本 | verify-numbers<br>risk-review | GPT-5 | 只读

岗位 | 常做的活 | 难度 | 模型与强度 | 理由 | 替补 | 升降档
---|---|---|---|---|---|---
阿明 | 选样、拆单、排期 | B3 | GPT-5 高 | 退款规则有两种读法 | Sonnet 4 | 只排期时降
阿明二号 | 去重、分组、合计 | B2 | Sonnet 4 默认 | 按票号有例子可对 | GPT-5 | 跨月重算时升
阿青 | 手算、抽查、找差额 | C2 | GPT-5 高 | 金额错了难追回 | Sonnet 4 | 只抽样时降

| 编号 | 活 | 等谁 | 谁做 | 谁验 | 怎么算完 |
|---|---|---|---|---|---|
| 1 | 合并退款 | 阿明给假数据 | 阿明二号 | 阿青 | 票据逐行相符 |
假设每张票都有编号。最多两人同时干，等同一份导出。没有单设交付岗，只在内网跑。
首周先试跨月退款和冲销。是否批准这份方案开工？`;

const museum = `主人说：“余额查不到，这次上限 12 元，到顶就停；要快，先交能演示的版本。”
两个人：编辑写导览，领队查展品名。没有专门的摄影岗，因为只用馆里给的图片。
｜角色｜职责｜禁区｜验收人｜首选模型｜技能｜能改哪里｜
｜---｜---｜---｜---｜---｜---｜---｜
｜领队｜挑三件代表作，核对展签｜改原图｜主人｜贵（型号待定）｜lead-bot-team｜展品清单｜
｜编辑｜写儿童版导览词｜补写未考证的年代｜由领队验收｜中档（型号待定）｜verification-before-completion｜导览词｜

| 岗位 | 最常做的活 | 级别 | 首选模型和强度 | 为什么 | 谁顶替 | 什么情况升档 / 降档 |
|---|---|---|---|---|---|---|
| 领队 | 选件、核对、定顺序 | B3 | 贵（型号待定），高 | 要比较不同年代的说法 | 编辑另开对话 | 仅核展签时降 |
| 编辑 | 看展签、改写、压字数 | A3 | 中档（型号待定），默认 | 儿童词汇要筛选 | 领队另开对话 | 难解的典故升档 |
假设先用馆内屏幕。一次只放一条录音，第一周试嘈杂环境能否听清。对外播放请主人批准。`;

const warehouse = `核对后还剩 90%，速度优先，正式交付，最多花 40%，不够就换另一家。
仓库迁移用 6 个 bot。页面和导入能同时做，写、查、执行要分人。改真库存前请主人批准。
| bot 名字 | 主要职责 | 不能碰 | 谁来验收 | skills | 模型 | 能改哪里 |
|---|---|---|---|---|---|---|
| 梧桐 | 记里程碑、分批放行 | 不碰真库 | 主人 | build-team | GPT-5 | 排期表 |
| 竹子 | 做扫码复核页 | 导入程序 | 松子 | frontend-design / web-design-guidelines / interface-check | Sonnet 4 | 复核页 |
| 石头 | 写导入脚本 | 线上账号 | 海星 | systematic-debugging | Sonnet 4 | 导入脚本 |
| 海星 | 查重复条码、复核回退办法 | 不改脚本 | 梧桐 | risk-review | GPT-5 | 只读 |
| 松子 | 逐行比期末数、走查页面 | 降低验收标准 | 梧桐 | webapp-testing，verify-numbers | GPT-5 | 只读 |
| 萤火 | 按批准的批次执行 | 擅改脚本 | 海星 | run-approved + release-check | Sonnet 4 | 执行记录 |

| 岗位 | 最常做的活 | 级别 | 首选模型和强度 | 为什么 | 谁顶替 | 什么情况升档 / 降档 |
|---|---|---|---|---|---|---|
| 梧桐 | 排期、拆批、协调 | B3 | GPT-5 高 | 得在多条路线中选 | Sonnet 4 | 只排期时降 |
| 竹子 | 写扫码页、展示差异、导出 | B2 | Sonnet 4 默认 | 有原型能对 | GPT-5 | 多设备同时扫时升 |
| 石头 | 去重、分批、回滚 | C2 | Sonnet 4 高 | 主键错会串仓 | GPT-5 | 只写日志时降 |
| 海星 | 看锁、查账号、核权限 | C3 | GPT-5 高 | 得还原并发现场 | Sonnet 4 | 查静态配置时降 |
| 松子 | 清点、扫码、对单 | B1 | GPT-5 默认 | 逐项有标准 | Sonnet 4 | 不明差异交海星 |
| 萤火 | 核批号、执行、留回执 | C1 | Sonnet 4 默认 | 有固定脚本 | GPT-5 | 未匹配批次先停 |
假设有测试仓。最多 3 人同时干，真库只有一个写入口。不单设发布岗，每季度才发一次。
第一周先在副本上演练两台机器重复扫码，写的人不能自己验收。
是否批准这份方案开工？`;

for (const [title, plan] of Object.entries({ 小店菜单: menu, 诊所月结: invoices, 馆内导览: museum, 六人迁仓: warehouse })) {
  test(`${title}：完整方案不报错也不提醒`, () => assert.deepEqual(checkPlan(plan), []));
}

// 每次只改好方案里的一处。要报在原行，不能用无关的提醒把真正的漏报盖过去。
function change(plan, from, to, expected, level = '错误') {
  const at = plan.indexOf(from);
  assert.notEqual(at, -1, `样例里找不到：${from}`);
  const line = plan.slice(0, at).split('\n').length;
  const issues = checkPlan(plan.replace(from, () => to));
  assert.equal(issues.length, 1, JSON.stringify(issues));
  assert.equal(issues[0].line, line);
  assert.equal(issues[0].level, level, issues[0].message);
  assert.match(issues[0].message, expected);
}

test('先报人数，不能用后文补齐主人的回答', () => change(menu, menu.split('\n')[0] + '\n', '', /先.*问清.*再定人数/));
test('花费上限不代表剩余额度', () => change(invoices, '额度没问题（剩 80%） / ', '', /剩余额度/));
test('查不到余额且没给上限，不能接受“你查到的就对”', () => change(museum, '这次上限 12 元', '你查到的就对', /剩余额度/));
test('没有选快、平衡还是省', () => change(menu, '选省，', '', /平衡/));
test('仍在问余额对不对，不能算确认过了', () => change(menu, '还剩六成，', '还剩六成，对吗？', /先问清/));
test('领导自己默认平衡，不能替主人做决定', () => change(menu, '选省，', '默认按平衡，', /平衡/));
test('缺交付标准，不能从第一周的工作猜', () => change(warehouse, '正式交付，', '', /做到什么程度/));
test('核对过余额仍要说明这次能用多少', () => change(menu, '最多用一成，', '', /能用多少/));
test('写了上限，没说用完怎么办', () => change(menu, '，用完先停下来问', '', /用完后/));
test('岗位表：同名，带括注和加粗', () => change(menu, '| 阿乔 | Sonnet 4 |', '| **小禾**（前端） | Sonnet 4 |', /小禾.*换另一个人/));
test('分工表：做的人也验收', () => change(invoices, '阿明二号 | 阿青 | 票据', '阿明二号 | 阿明二号 | 票据', /阿明二号.*验收/));
test('验收人写“本人”', () => change(museum, '由领队验收', '本人', /编辑.*另一个人/));
test('模型格写待填', () => change(warehouse, 'risk-review | GPT-5', 'risk-review | 待填', /海星.*模型.*档次/));
test('岗位表专门留了模型格却没填', () => change(menu, 'Sonnet 4 | `interface-check`', ' | `interface-check`', /小禾.*模型/));
test('模型表没有理由，只写了便宜', () => change(menu, '有现成样式', '便宜', /具体理由/, '提醒'));
test('空职责', () => change(menu, '做点单页，标清冷热和加料价', ' ', /小禾.*负责/));
test('没有验收人', () => change(museum, '由领队验收', '—', /谁来验收/));
test('技能名留空', () => change(invoices, 'verify-numbers<br>risk-review', '', /阿青.*技能名/));
test('给一个人配了四个技能', () => change(warehouse, 'webapp-testing，verify-numbers', 'webapp-testing，verify-numbers、risk-review；small-task', /4 个技能.*1 到 3/));
test('未知技能只请主人核对来源', () => change(warehouse, 'run-approved', 'stock-recount', /stock-recount.*主人核对.*来源/, '提醒'));
test('清单里看过但没收的技能不算通过', () => change(menu, 'interface-check', 'doc-coauthoring', /核对.*来源/, '提醒'));
test('自写技能标了待验证，仍只提醒核对', () => change(museum, 'verification-before-completion', '展签校对（自写，待验证）', /展签校对.*来源/, '提醒'));
test('不许把沉默当作批准', () => change(menu, '是否批准这份方案开工？', '主人不答就开工。', /明确批准/));
test('另写的分工与表格矛盾：小禾写，小禾验', () => change(menu, '小禾做手机菜单，阿乔对照店里的价目表验收', '小禾写手机菜单，由小禾验收', /验收自己的活/));

test('边界：主人指定用免费模型直到用完，不能把“免费”单独当成余额', () => {
  const condition = '主人的决定：额度是本地免费模型，最多 3 人同时跑，一直用，真用完才停；选平衡；正式交付。';
  const plan = menu.replace(/^[^\n]+/, condition);
  assert.deepEqual(checkPlan(plan), []);
  change(plan, '一直用，', '', /能用多少/, '提醒');
});

test('边界：人数写在“同时”前，也不能当额度；同一句写了金额仍能认', () => {
  change(menu, '最多用一成', '最多 2 人同时做', /能用多少/);
  assert.deepEqual(checkPlan(menu.replace('最多用一成', '2 人同时做合计最多花 8 元')), []);
});

test('边界：有选型理由但缺顶替人，或反过来，只问缺的那一项', () => {
  const [backup] = checkPlan(menu.replace('有现成样式 | GPT-5', '有现成样式 | 待填'));
  assert.equal(backup.level, '提醒');
  assert.match(backup.message, /顶替/);
  assert.doesNotMatch(backup.message, /理由/);
  const [reason] = checkPlan(menu.replace('有现成样式', '贵'));
  assert.match(reason.message, /具体理由/);
  assert.doesNotMatch(reason.message, /顶替/);
});

test('边界：任务写了谁验，也得写谁做', () => {
  change(invoices, '阿明二号 | 阿青 | 票据', '待填 | 阿青 | 票据', /谁做/);
});

test('边界：只有自测不能说明谁验收，已有终验人时不误报', () => {
  change(menu, '| 阿乔 | Sonnet 4 |', '| 小禾（自测） | Sonnet 4 |', /谁来验收/, '提醒');
  change(menu, '| 阿乔 | Sonnet 4 |', '| 自查，自己终验 | Sonnet 4 |', /另一个人/);
  assert.deepEqual(checkPlan(menu.replace('| 阿乔 | Sonnet 4 |', '| 阿乔终验、自己先自查 | Sonnet 4 |')), []);
});

test('边界：验收人是两名队员，不能漏掉参与写的人，也不能拆开人名中的和', () => {
  change(invoices, '阿明二号 | 阿青 | 票据', '阿明二号 | 阿青与阿明二号 | 票据', /验收自己的活/);
  const plan = invoices.replaceAll('阿明二号', '阿青和风').replaceAll('阿明', '风');
  assert.deepEqual(checkPlan(plan), []);
});

test('边界：危险操作的起草人排在执行人后面，普通任务不套用这条', () => {
  const plan = menu + '\n\n| 危险操作 | 执行人 | 起草人 | 谁验 |\n|---|---|---|---|\n| 付款 | 小禾 | 阿乔 | 主人 |';
  assert.deepEqual(checkPlan(plan), []);
  change(plan, '付款 | 小禾 | 阿乔', '付款 | 小禾 | 小禾', /起草.*执行/);
  assert.deepEqual(checkPlan(plan.replace('危险操作', '普通任务').replace('付款 | 小禾 | 阿乔', '试排 | 小禾 | 小禾')), []);
});

test('边界：后面的禁令和审批问题不能遮住前面一句，也不把提问当指令', () => {
  change(menu, '是否批准这份方案开工？', '主人不回复就开工；不许发给顾客。是否批准这份方案开工？', /明确批准/);
  for (const sentence of ['主人不回就开工？', '禁止自写自验。', '反例：主人不回就开工。', '“不回就开工”这条作废。']) {
    assert.deepEqual(checkPlan(menu + '\n' + sentence), []);
  }
});

test('边界：同一个技能换个大小写重复列出，不多算一个', () => {
  assert.deepEqual(checkPlan(warehouse.replace('frontend-design /', 'FRONTEND-DESIGN / frontend-design /')), []);
});

test('分工复核：表里明确写了没有危险操作，不拦普通任务', () => {
  const table = '\n\n| 活 | 危险操作 | 起草人 | 执行人 | 谁验 |\n|---|---|---|---|---|\n| 排版 | 否 | 小禾 | 小禾 | 阿乔 |';
  for (const value of ['否', '无', '没有']) assert.deepEqual(checkPlan(menu + table.replace('否', value)), []);
});

test('分工复核：两人同岗，验收格只提岗位时先核对，点明是本人时仍报错', () => {
  const plan = menu.replace('| 小禾 | 做点单页', '| 页面（小禾） | 做点单页')
    .replace('| 阿乔 | 定试菜范围', '| 页面（阿乔） | 定试菜范围');
  change(plan, '| 阿乔 | Sonnet 4 |', '| 页面 | Sonnet 4 |', /谁来验收/, '提醒');
  change(plan, '| 阿乔 | Sonnet 4 |', '| 页面（小禾） | Sonnet 4 |', /换另一个人/);
});

test('分工复核：提到同时改同一份文件先提醒，错开时间和分开文件不提醒', () => {
  const end = '是否批准这份方案开工？';
  change(menu, end, '小禾和阿乔同时修改同一份文件。', /同一份文件/, '提醒');
  for (const text of ['小禾和阿乔先后改同一份文件。', '不许两人同时改同一份文件。', '两人同时改不同的文件。']) {
    assert.deepEqual(checkPlan(menu.replace(end, text)), []);
  }
});

for (const [title, counts] of [
  ['共享技能', [[3, '错误', 5]]], ['按编制分工', [[3, '错误', 6]]],
  ['到岗安排', [[3, '错误', 4]]], ['另列技能', [[8, '错误', 4], [14, '提醒', 4]]],
]) {
  test(`实稿：${title}，只查员工，工具和步骤不混进技能数`, () => {
    const issues = checkPlan(menu.split('\n')[0] + '\n' + fixture(title));
    const found = issues.filter(i => /\d+ 个技能[。；，]/.test(i.message));
    assert.deepEqual(found.map(i => [i.line - 1, i.level, Number(i.message.match(/(\d+) 个技能/)[1])]), counts);
    assert.ok(!issues.some(i => /没认出岗位表|没认出这些岗位信息/.test(i.message)));
    assert.ok(issues.filter(i => !found.includes(i)).every(i => i.line <= 5));
    if (title === '到岗安排') assert.ok(issues.some(i => i.line === 5 && /字幕.*缺模型/.test(i.message)));
  });
}

test('实稿：开头说明后有完整决定，只指明原行；待验证的技能只合并核对来源', () => {
  const plan = fixture('决定在说明后') + '\n\n' + menu.slice(menu.indexOf('| 岗位 |'));
  const issues = checkPlan(plan);
  assert.deepEqual(issues.map(i => [i.line, i.level]), [[5, '提醒'], [9, '提醒']]);
  assert.match(issues[0].message, /第 5 行.*挪到第一行/);
  assert.match(issues[1].message, /choose-book.*check-edition.*来源/);
  assert.doesNotMatch(issues[1].message, /请标|待验证/);
  assert.ok(checkPlan(plan.replace('平衡；', '')).some(i => /平衡/.test(i.message)));
});

test('实稿：进度、人类岗位和里程碑表不能触发岗位检查，也不能充当岗位表', () => {
  for (const title of ['共享技能', '按编制分工', '到岗安排']) {
    const other = fixture(title).split('\n\n')[1];
    assert.deepEqual(checkPlan(menu + '\n\n' + other), []);
    assert.ok(checkPlan(menu.split('\n')[0] + '\n' + other).some(i => /没认出岗位表/.test(i.message)));
  }
});

test('岗位说明分行写，或一个人一行，问题指到具体字段', () => {
  const cards = `## 阿乔
- **负责什么**：核对定价，分配返工
- **不许碰什么**：页面
- **谁验收**：主人
- **用什么模型**：GPT-5
- **技能**：build-team 和 verify-numbers

- 小禾：职责：写点单页；不碰：收款；验收人：阿乔；模型：Sonnet 4；技能：interface-check`;
  const plan = menu.replace(/\| 名字[^]*?(?=\n\n)/, () => cards);
  assert.deepEqual(checkPlan(plan), []);
  change(plan, '模型**：GPT-5', '模型**：', /阿乔.*缺模型/);
  change(plan, '验收**：主人', '验收**：阿乔', /阿乔.*换另一个人/);
  change(plan, '技能：interface-check', '技能：order-test', /order-test.*核对/, '提醒');
});

test('整列模型另放在模型表时按人名查，两张表都没写才报缺列', () => {
  const plan = menu.replace(' 模型 |', '').replace('---|---|---|---|---|---|', '---|---|---|---|---|')
    .replace(' GPT-5 |', '').replace(' Sonnet 4 |', '');
  assert.deepEqual(checkPlan(plan), []);
  const issues = checkPlan(plan.split('| 岗位 |')[0]);
  assert.ok(issues.some(i => i.level === '错误' && i.line === 3 && /模型/.test(i.message)));
});

test('按姓名核对，不能把两个同岗位的人当成一个人', () => {
  const plan = menu.replace('| 小禾 | 做点单页', '| 页面（小禾） | 做点单页').replace('| 阿乔 | Sonnet 4 |', '| 页面（小田） | Sonnet 4 |');
  assert.deepEqual(checkPlan(plan), []);
});

test('模板里没填的四个问题不能当成回答', () => {
  const sample = readFileSync(join(scripts, '../templates/分工表.md'), 'utf8');
  const issues = checkPlan(sample);
  assert.ok(issues.some(i => i.level === '错误' && i.line === 5 && /问清/.test(i.message)));
});

test('不同说法的花费上限和自定交付标准，拿不准只提醒', () => {
  const revised = line => menu.replace(/^[^\n]+/, () => line);
  assert.deepEqual(checkPlan(revised('主人确认：额度充足，选省，内部使用，能用四分之一，耗尽请示。')), []);
  assert.deepEqual(checkPlan(revised('主人确认：额度够，省着用，给同事每天看一眼，用两成，用完等明天重置。')), []);
  const issues = checkPlan(revised('还剩 50%，平衡，店长点两下能出小票，用到三成就停。'));
  assert.equal(issues.length, 1);
  assert.equal(issues[0].level, '提醒');
  assert.match(issues[0].message, /程度/);
});

test('写明自测后另有人验收，名字相近也不误报', () => {
  const plan = invoices.replace('| 阿明 | 只看假数据', '| 阿明二号自测，阿明终验 | 只看假数据');
  assert.deepEqual(checkPlan(plan), []);
  assert.deepEqual(checkPlan(plan.replace('阿明二号自测', '阿明二号（自测）')), []);
});

test('整篇用代码围栏包住，仍能找到问题原行', () => {
  const plan = '```markdown\n' + menu + '\n```\n';
  assert.deepEqual(checkPlan(plan), []);
  change(plan, 'interface-check', 'menu-test', /menu-test.*核对/, '提醒');
});

test('空行、注释、引号、换行格式和例子不改变行号', () => {
  const plan = '\uFEFF\r\n<!-- 注释\r\n第二行 -->\r\n' + menu.replaceAll('\n', '\r\n') +
    '\r\n```md\r\n| 谁做 | 谁验 |\r\n| 错例 | 错例 |\r\n```';
  assert.deepEqual(checkPlan(plan), []);
  change(plan, '| 阿乔 | Sonnet 4 |', '| 自己 | Sonnet 4 |', /验收/);
});

test('转义竖线、技能路径、数字档次以外的写法', () => {
  const plan = menu.replace('点单页', '点单页（堂食 \\| 外带）').replace('interface-check', 'role-skills/interface-check/SKILL.md')
    .replace('还剩六成，选省，能展示就行，最多用一成，用完先停下来问', '额度已核对；均衡；内部试用；只用一小部分，超了先问我');
  assert.deepEqual(checkPlan(plan), []);
});

test('上万字及缺竖线的行只提醒错位，后面的岗位照查', () => {
  const plan = warehouse.replace('记里程碑、分批放行', '清点。'.repeat(5000)).replace('| 导入程序 |', ' 导入程序 |').replace('run-approved', 'stock-fix');
  const issues = checkPlan(plan);
  assert.deepEqual(issues.map(i => [i.line, i.level]), [[6, '提醒'], [10, '提醒']]);
  assert.match(issues[0].message, /竖线/);
  assert.match(issues[1].message, /stock-fix/);
});

test('乱格式和空方案不崩，不把没看懂说成检查通过', () => {
  for (const text of ['', '\uFEFF\n', '````\n\n', ' | | |\n---\n', '🥝'.repeat(7000), '|||\r\n~~\r#无标题\r' + '|'.repeat(5000)]) {
    const issues = checkPlan(text);
    assert.ok(issues.length && issues.every(i => Number.isInteger(i.line) && i.line > 0));
  }
});

test('命令行：别的工作目录、中文路径、只读、返回值以及读不到文件时的提示', t => {
  const cwd = mkdtempSync(join(realpathSync.native(tmpdir()), '试验 方案 '));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const file = '团队 方案.md';
  const run = (...args) => {
    const result = spawnSync(process.execPath, [join(scripts, 'plan-check.mjs'), ...args], { cwd, encoding: 'utf8' });
    return [result.status, result.stdout + result.stderr];
  };
  for (const [plan, code, wording] of [
    [menu, 0, /0 处错误，0 条提醒/],
    [menu.replace('interface-check', 'custom-menu'), 0, /第 6 行 .*提醒.*custom-menu/],
    [menu.replace('阿乔 | Sonnet 4', '本人 | Sonnet 4'), 1, /第 6 行 .*错误.*另一个人/],
  ]) {
    writeFileSync(join(cwd, file), plan);
    const [status, output] = run(file);
    assert.equal(status, code, output);
    assert.match(output, wording);
    assert.equal(readFileSync(join(cwd, file), 'utf8'), plan);
  }
  assert.equal(run()[0], 2);
  assert.equal(run('--help')[0], 0);
  const [code, message] = run('不存在.md');
  assert.equal(code, 2);
  assert.match(message, /读不了方案/);
  assert.doesNotMatch(message, /at .*\.mjs/);
});
