// node scripts/check-course.mjs。只读教材。课文里的反引号路径从教材根目录算，
// 建队技能里的短路径和 Markdown 链接从所在目录算。
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const skill = 'build-team/SKILL.md';
const job = 'templates/岗位说明.md';
const task = 'templates/任务单.md';
const small = 'build-team/role-skills/small-task/SKILL.md';
const manual = 'templates/lead-bot-team/SKILL.md';
const setup = 'platforms/orca-setup.md';
const proposal = 'templates/方案.md';
const ledger = 'templates/记账.md';
const lessons = ['1-接任务', '2-定架构', '3-建bot', '4-配skill', '5-派活验收', '6-复盘']
  .map(name => `course/${name}.md`);
const sources = ['ENROLL.md', ...lessons, skill, job, task, small, setup, proposal, ledger,
  'build-team/roles.md', 'build-team/models.md', 'build-team/踩坑经验.md', manual];

// 按实际文件名逐段查，Windows 上也能发现大小写错误。只认普通文件和目录。
function directoryIndex(base = root) {
  const dirs = new Map();
  return name => {
    let dir = base;
    const parts = name.split('/');
    for (const [i, part] of parts.entries()) {
      if (!dirs.has(dir)) dirs.set(dir, readdirSync(dir, { withFileTypes: true }));
      const entry = dirs.get(dir).find(e => e.name === part);
      if (i === parts.length - 1) return entry;
      if (!entry?.isDirectory()) return;
      dir = join(dir, part);
    }
  };
}

export function readCourse() {
  const entry = directoryIndex();
  const docs = new Map();
  for (const name of sources) {
    if (entry(name)?.isFile()) docs.set(name, readFileSync(join(root, name), 'utf8'));
  }
  return docs;
}

function rows(file, text) {
  let fence;
  return text.replace(/^\uFEFF/, '').replace(/<!--[\s\S]*?-->/g, s => s.replace(/[^\n]/g, ' '))
    .split(/\r\n?|\n/).map((line, i) => {
      const mark = line.match(/^\s*(`{3,}|~{3,})/)?.[1];
      if (mark && !fence) fence = mark;
      else if (fence && mark?.startsWith(fence) && line.trim() === mark) fence = undefined;
      return { file, line: i + 1, text: mark || fence ? '' : line };
    });
}

function section(lines, heading) {
  const start = lines.findIndex(r => heading.test(r.text));
  if (start < 0) return [];
  const end = lines.findIndex((r, i) => i > start && /^#{1,2}\s/.test(r.text));
  return lines.slice(start, end < 0 ? undefined : end);
}

function fields(lines, quote = false) {
  const pattern = quote ? /^>\s*\*\*(.+?)\*\*：(.*)$/ : /^\s*(?:-|\d+\.)\s+\*\*(.+?)\*\*(?:：(.*))?$/;
  return lines.flatMap(row => {
    const m = row.text.match(pattern);
    return m ? [{ ...row, name: m[1], value: m[2] ?? '' }] : [];
  });
}

function checkWorkflow(docs, error) {
  const enroll = docs.get('ENROLL.md');
  const prep = enroll.find(r => /^4\. \*\*备好拆队 skill/.test(r.text));
  if (!prep || !['--check', 'build-team/models.md', 'build-team/roles.md', 'build-team/role-skills/'].every(s => prep.text.includes(s))) {
    error(prep ?? enroll[0], '复用前要核对配套教材，不能只看安装记录和入口文件。');
  }

  for (const [file, heading] of [['ENROLL.md', /^## 先守/], [skill, /^## 0\./], [manual, /^## 接到任务/]]) {
    const part = section(docs.get(file), heading);
    const rule = part.find(r => r.text.includes('先盘点')) ?? part[0] ?? docs.get(file)[0];
    if (!rule.text.includes('四项没答齐只问缺项，不说人数、不出初案、不组队')) {
      error(rule, '四项没答齐前，只问缺项，先别定人或出方案。');
    }
    if (!/提交后.*是否批准这份方案开工？.*没明确批准就等/.test(rule.text)) {
      error(rule, '交方案后要单独问是否批准，没明确批准就等。');
    }
  }
  const practice = section(docs.get(setup), /^## 8\./);
  for (const row of practice) {
    if (/不知道[^。；]{0,16}(?:也算答|就先按|就定)/.test(row.text)) {
      error(row, '不知道剩余额度时，请主人说清余额或用到哪算停，不能替主人定额度。');
    }
  }
}

function checkFields(docs, error) {
  const at = file => ({ file, line: 1 });
  const plan = section(docs.get(skill), /^## 6\.\s/);
  const soul = plan.find(r => r.text.startsWith('`SOUL.md` 写：'));
  const names = soul?.text.match(/^`SOUL\.md` 写：(.+?)。$/)?.[1].split('、') ?? [];
  const help = ['什么时候停下来问', '怎么问'];
  const original = fields(plan, true);
  const copy = /照抄\s*`build-team\/SKILL\.md`\s*第\s*6\s*步/;

  const roleFields = ['名字', '负责什么', '能改哪里', '不许碰什么', '谁验收它', '模型', '技能（skill）'];
  const modelFields = ['岗位', '最常做的活', '级别', '首选模型和强度', '为什么', '谁顶替', '什么情况升档 / 降档'];
  const table = plan.find(r => /^\d+\. 一张表：/.test(r.text));
  const columns = table?.text.split(/[：；]/)[1].split('、') ?? [];
  compare(table ?? plan[0] ?? at(skill), '第 6 步方案表的项目', roleFields, columns);
  // 只对照表头。正文、其他表格或示例里也可能提到同一个字段。
  function header(file, expected) {
    const lines = docs.get(file);
    const row = lines.find(r => r.text.startsWith('|') && r.text.split('|')[1].trim() === expected[0]);
    const fields = row?.text.trim().slice(1, -1).split('|').map(s => s.trim()) ?? [];
    compare(row ?? lines[0], `${expected[0]}表的表头`, expected, fields);
  }
  header(proposal, roleFields);
  header(proposal, modelFields);
  header('build-team/models.md', modelFields);
  header(ledger, ['日期', '活', '谁做', '模型', '干活用时', '等待用时', '返工次数', '版本和留档位置', '谁验的', '验收结果', '证据或没试的原因', '没做好的原因']);
  const first = docs.get(proposal)[0];
  if (!/主人确认.*剩余额度.*快.*平衡.*省.*做到什么程度.*能用多少.*用完怎么办/.test(first.text)) {
    error(first, '方案第一行应留出主人确认的四项和用完额度后的安排。');
  }
  for (const file of ['build-team/roles.md', manual]) {
    const header = docs.get(file).find(r => /^\|\s*(岗位|bot)\s*\|/.test(r.text));
    if (!header?.text.split('|').some(cell => cell.trim() === '能改哪里')) {
      error(header ?? at(file), '表头缺少“能改哪里”。');
    }
  }

  function compare(where, title, expected, actual) {
    if (!expected.length || expected.length !== actual.length || expected.some((n, i) => n !== actual[i])) {
      error(where, `${title}不一致。应为：${expected.join('、')}；读到：${actual.join('、') || '空'}。`);
    }
  }

  compare(plan[0] ?? at(skill), '第 6 步求助原文的项目', help, original.map(r => r.name));
  for (const row of original) {
    if (!row.value.trim()) error(row, `求助原文缺少“${row.name}”的内容。`);
  }

  for (const [template, lesson, heading] of [[job, lessons[2], /^## 岗位说明/], [task, lessons[4], /^## 派活/]]) {
    const items = fields(docs.get(template));
    const expected = items.map(r => r.name);
    const part = section(docs.get(lesson), heading);
    const listed = fields(part);
    if (lesson === lessons[4] && !part.some(r => r.text.includes('拿任务单对照现行岗位说明'))) {
      error(part[0] ?? at(lesson), '派活前要拿任务单对照现行岗位说明。');
    }
    if (!expected.length || new Set(expected).size !== expected.length) error(at(template), '模板项目为空或重名。');
    // 模板自己的必填项要先查，不能把残缺的模板当成课文的标准。
    const missing = help.filter(name => !expected.includes(name));
    if (missing.length) {
      error(items.at(-1) ?? at(template), `模板缺少“${missing.join('”“')}”。`);
      continue;
    }
    if (template === job) {
      if (!expected.includes('能改哪里')) error(at(template), '岗位说明缺少“能改哪里”。');
      compare(soul ?? plan[0] ?? at(skill), `第 6 步岗位说明与 ${job} 的项目`, expected, names);
    } else {
      const line = docs.get(manual).find(r => r.text.startsWith('任务单写：'));
      const list = line?.text.match(/^任务单写：(.+)。$/)?.[1].split('、') ?? [];
      compare(line ?? at(manual), '领导手册与任务单的项目', expected, list);
    }
    compare(part[0] ?? at(lesson), `课文与 ${template} 的项目`, expected, listed.map(r => r.name));
    if (!part.some(r => copy.test(r.text) && r.text.includes('求助原文'))) {
      error(part[0] ?? at(lesson), '求助原文应指向建队第 6 步。');
    }
    // 模板留给填表人的是抄写指示；若已经填了文字，就和同名项逐字比。
    for (const [i, name] of help.entries()) {
      const row = items.at(i - 2);
      const label = listed.at(i - 2);
      const value = original.find(r => r.name === name)?.value;
      const pointer = row?.value.replace(/\s/g, '') === '照抄`build-team/SKILL.md`第6步同名项。';
      if (row?.name !== name || (!pointer && row.value !== value)) {
        error(row ?? at(template), `“${name}”与第 6 步求助原文不一致。`);
      }
      if (label?.name === name && label.value && label.value !== value) error(label, `“${name}”与求助原文不一致。`);
    }
  }
  const stop = fields(docs.get(small)).filter(row => row.name === help[0]);
  if (stop.length !== 1 || !stop[0].value || stop[0].value !== original[0]?.value) {
    error(stop[0] ?? at(small), '小活的停手规矩必须与建队第 6 步“什么时候停下来问”逐字相同。');
  }
  // 防止在指向原文的下一行又贴了一段过期规矩，例如只改了重试次数。
  for (const lines of docs.values()) {
    for (const row of lines) {
      if (!/碰到数据库、密码|其他操作第一次失败|试了几次就报几次|没试就问的/.test(row.text)) continue;
      if (!original.some(r => r.value && row.text.endsWith(r.value))) error(row, '求助规矩与第 6 步原文不一致。');
    }
  }
}

// 排除读者自己生成的文件，不把安装标记、待装目录和交付物当作仓库文件。
const generated = new Map([
  ['ENROLL.md', ['待装/', 'skills/', '.botschool-install.json']],
  [skill, ['团队/', '方案.md', 'SOUL.md']], ['build-team/models.md', ['方案.md']],
  // 安装附带的两份说明里，这些是第三方示例、策略名、用户配置和路径占位符。
  ['build-team/skills-catalog/README.md', ['with_server.py', 'skills/']],
  ['build-team/tools/session-guard/README.md', [
    'tool.use', 'websearch.use', 'opencode.json', 'opencode.jsonc', '~/.config/opencode/opencode.jsonc', '/', './私有目录',
  ]],
]);

function checkReferences(docs, error, baseDir = root) {
  const entry = directoryIndex(baseDir);
  const steps = new Map();
  for (const [file, lines] of docs) {
    const enroll = file === 'ENROLL.md';
    const body = enroll ? section(lines, /^## 步骤/) : lines;
    const pattern = enroll ? /^(\d+)\.\s/ : /^## (\d+)\.\s/;
    steps.set(file, new Set(body.map(r => r.text.match(pattern)?.[1]).filter(Boolean)));
  }

  // 依次读同一行的文件名和步号。“第 0 步”既可能指 models.md，也可能指 SKILL.md。
  const token = /`([^`]+)`|\]\(([^)\s]+)\)|(配置(?:到)?)?第\s*(\d+)(?:\s*(?:到|至|[-~])\s*(\d+))?\s*步|[。；！？]|((?:build-team|course|templates|platforms|skills-catalog)\/[\p{L}\d_./-]+?\.md)/gu;
  for (const [file, lines] of docs) {
    if (file === setup) continue; // 向导里有用户路径；这里只用标题核对配置步骤。
    for (const row of lines) {
      let target = file;
      // 外部网址可能也以 skills-catalog/README.md 结尾，不能截下来当本地文件。
      const text = row.text.replace(/https?:\/\/[^\s`)，。；）]+/gi, '');
      for (const [, inline, link, config, from, to, plain] of text.matchAll(token)) {
        const code = inline ?? plain;
        if (from) {
          if (config && file === 'ENROLL.md') target = setup;
          const numbers = steps.get(target);
          const end = Number(to ?? from);
          if (!Number.isSafeInteger(end) || end < Number(from) || end - Number(from) > (numbers?.size ?? 0)) {
            error(row, `${target} 没有第 ${from} 到 ${to ?? from} 步。`);
            continue;
          }
          for (let n = Number(from); n <= end; n++) {
            if (!numbers?.has(String(n))) error(row, `${target} 找不到第 ${n} 步。`);
          }
          continue;
        }
        if (!code && !link) { target = file; continue; }
        const raw = (code ?? link).split(/[?#]/)[0];
        if (!raw || /^(?:\w+:|\/\/)/.test(raw) || generated.get(file)?.includes(code)) continue;
        if (code && (/\s/.test(raw) || !/\/|\.[a-z\d]+$/i.test(raw))) continue;
        const local = link || raw.startsWith('.') || (file.startsWith('build-team/') && !plain && !raw.startsWith('build-team/'));
        const base = local ? posix.dirname(file) : file === 'ENROLL.md' && raw === 'SKILL.md' ? 'build-team' : '.';
        const path = posix.join(base, raw).replace(/\/$/, '');
        const found = entry(path);
        if (raw.endsWith('/') ? !found?.isDirectory() : !found?.isFile()) error(row, `找不到教材路径：${path}`);
        if (path.endsWith('.md')) target = path;
      }
    }
  }
}

// 试课用：只看临时家目录里的技能，不回源仓库补文件。
export function checkInstalled(dir) {
  const docs = new Map();
  const errors = [];
  const error = ({ file, line }, message) => errors.push(`${file}:${line}: ${message}`);
  function walk(subdir) {
    for (const child of readdirSync(join(dir, subdir), { withFileTypes: true })) {
      const file = posix.join(subdir, child.name);
      if (child.isDirectory()) walk(file);
      if (!child.isFile() || !file.endsWith('.md')) continue;
      const lines = rows(file, readFileSync(join(dir, file), 'utf8'));
      docs.set(file, lines);
      for (const row of lines) {
        for (const [ref] of row.text.matchAll(/第\s*[\d一二三四五六七八九十]+\s*课/g)) error(row, `安装后没有${ref}。`);
      }
    }
  }
  walk('');
  checkReferences(docs, error, dir);
  return errors;
}

export function checkCourse(texts = readCourse()) {
  const errors = [];
  const error = ({ file, line }, message) => errors.push(`${file}:${line}: ${message}`);
  const docs = new Map();
  for (const file of sources) {
    const text = texts.get(file);
    if (!text?.trim()) error({ file, line: 1 }, '教材缺失或为空。');
    docs.set(file, rows(file, text ?? ''));
  }
  checkFields(docs, error);
  checkWorkflow(docs, error);
  checkReferences(docs, error);
  return errors;
}

if (import.meta.main ?? (process.argv[1] && existsSync(process.argv[1]) &&
    realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))) {
  const errors = checkCourse();
  if (errors.length) {
    for (const message of errors) console.error(message);
    process.exitCode = 1;
  } else console.log('教材检查通过：入学、方案、岗位说明、任务单、记账、文件与步号、求助原文。');
}
