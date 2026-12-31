// node --test scripts/check.test.mjs。只在临时副本里改文件，每次只造一个错误。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkLang } from './check-lang.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const tempRoot = realpathSync.native(tmpdir());
const page = 'docs/index.html';
const enPage = 'docs/en.html';
const guide = 'platforms/orca-setup.md';
const note = '核对 链接.md';
const read = file => readFileSync(join(repo, file), 'utf8');
let copy;

before(() => {
  copy = mkdtempSync(join(tempRoot, 'BotSchool 检查 '));
  cpSync(repo, copy, {
    recursive: true,
    filter: path => !['.git', 'node_modules'].includes(basename(path)),
  });
  // 链接的正确目标由测试提供，介绍页换图、换脚本或改标题都不影响这些用例。
  const samples = join(copy, 'docs/核对样例');
  mkdirSync(samples);
  writeFileSync(join(samples, 'Intro.md'), '# 第一课');
  writeFileSync(join(samples, 'index.html'), '<div id="demo"></div>');
  writeFileSync(join(samples, 'cover.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  writeFileSync(join(samples, 'film.js'), '// 动画');
  writeFileSync(join(samples, 'player.js'), '// 播放器');
});
after(() => rmSync(copy, { recursive: true, force: true }));

// 用例串行共用一份副本。断言失败也要还原。
function put(t, file, text) {
  const path = join(copy, file);
  const old = existsSync(path) ? readFileSync(path) : null;
  t.after(() => old ? writeFileSync(path, old) : rmSync(path, { force: true }));
  if (text === null) rmSync(path, { force: true });
  else writeFileSync(path, text);
}

// 原文会随教材改版而移动，按改坏的那一行定位，不依赖检查脚本的实现。
function change(t, file, from, to) {
  const lines = read(file).split('\n');
  const i = lines.findIndex(line => line.includes(from));
  assert.notEqual(i, -1, `${file} 里没找到「${from}」，请更新 scripts/check.test.mjs 中的「${t.name}」`);
  lines[i] = lines[i].replace(from, to);
  put(t, file, lines.join('\n'));
  return i + 1;
}

function check(file, line, reason, count = 1) {
  const result = spawnSync(process.execPath, [join(copy, 'scripts/check.mjs')], {
    cwd: tempRoot, encoding: 'utf8', timeout: 10000,
  });
  if (result.error) throw result.error;
  const { status, stdout, stderr } = result;
  if (!file) {
    assert.equal(status, 0, stderr);
    assert.match(stdout, /检查通过/);
    assert.equal(stderr, '');
    return;
  }
  const expected = line === undefined ? file : `${file}:${line}: ${reason}`;
  assert.equal(status, 1, `应报「${expected}」，实际：${stdout}${stderr}`);
  assert.ok(stderr.split(/\r?\n/).some(s => s.startsWith(expected)), `应报「${expected}」，实际：${stderr}`);
  // 缺页、改提示词或只改中文链接也可能引起中英对照报错。逐条核对，原有检查仍需精确计数。
  const bilingual = file === page || file === 'README.md' ? checkLang(copy) : [];
  for (const message of bilingual) assert.ok(stderr.includes(message), stderr);
  assert.ok(stderr.includes(`检查失败：${count + bilingual.length} 处问题。`), stderr);
  return stderr;
}

test('从仓库外运行，原文件和自建样例都通过', () => check());

test('仓库检查会指出只在英文说明里改错的数字', t => {
  change(t, 'README.en.md', '175 lines', '178 lines');
  check('README 中的数字或单位不同');
});

test('中文、空格、井号、查询串、括号和重名标题能一起用', t => {
  put(t, '资料 #1(甲).markdown', '# **新手** ABC！\n\n## 新手 ABC\n\n另一个标题\n---\n');
  put(t, note, [
    '[第一处](<资料 %231(甲).markdown?x=2#新手-abc> "标题")',
    '[第二处](资料%20%231(甲).markdown#%E6%96%B0%E6%89%8B-abc-1)',
    '[下划线标题](资料%20%231\\(甲\\).markdown#另一个标题)',
    '[根目录](/docs/核对样例/Intro.md) [目录](docs/核对样例/#demo) [中文](核对%20链接.md)',
  ].join('\n'));
  check();
});

test('引用式链接和图片：不区分标签大小写，合并空白，允许省略重复标签', t => {
  put(t, note, [
    '[说明][ Bot  School ] ![封面][] [封面] [![图片](docs/核对样例/cover.svg)](docs/核对样例/Intro.md)',
    '', '[bot school]: <docs/核对样例/Intro.md#第一课> "入学"', '[封面]: docs/核对样例/cover.svg',
  ].join('\n'));
  check();
});

test('引用式标题按显示的文字跳转，链接标题里的方括号只是说明', t => {
  put(t, note, '## [入学][文档]\n\n[返回](#入学 "参考 [附录][一]")\n\n[文档]: docs/核对样例/Intro.md');
  check();
});

test('多层括号、带括号的说明和跨行的引用标签', t => {
  put(t, '课(入学(新)).md', '# 课');
  put(t, note, '[课](课(入学(新)).md "第 (1) 课") [资料][第一 课]\n\n[第一\n  课]: 课(入学(新)).md');
  check();
});

test('行内代码、缩进代码、围栏、注释和转义里的假链接不报错', t => {
  put(t, note, [
    '`[假](无.md)` `` ` ![假](无.png) ` `` \\[假](无.md)', '', '    [假](无.md)', '',
    '````md', '```', '[假][无]', '![假](无.png)', '````',
    '> ~~~', '> <img src="无.png">', '> ~~~', '<!-- [假](无.md) 无限额度 -->',
    '[站外](https://example.org) [邮箱](mailto:a@example.org) ![图](//example.org/a.png)',
  ].join('\n'));
  check();
});

test('HTML 和 SVG 的锚点、实体、图片候选和注释', t => {
  put(t, '图.svg', '<svg><g id="图层"/></svg>');
  put(t, '例.html', '<a name="A&amp;B"></a>');
  put(t, note, '<a id="本页"></a> [本页](#本页) [例](例.html#A%26B) ![图](图.svg#图层)');
  for (const file of [page, enPage]) {
    put(t, file, [
      '<img srcset="data:image/png;base64,AAAA 1x, 核对样例/cover.svg 2x">',
      '<style>/* url(无.png) */ a {background:url("核对样例/cover.svg")}</style>',
      '<script>/* a.src="无.png" */ // 无限额度\n</script>', read(file),
    ].join('\n'));
  }
  check();
});

for (const [name, text, line, reason] of [
  ['中文文件名', '[课](没这节课.md)', 2, '找不到目标：没这节课.md'],
  ['带空格的路径和标题', '[课](<没 这节课.md> "标题")', 2, '找不到目标：没 这节课.md'],
  ['空格没有转义', '[课](没 这节课.md)', 2, '找不到目标：没 这节课.md'],
  ['编码后的空格', '[课](没%20这节课.md)', 2, '找不到目标：没%20这节课.md'],
  ['错误的百分号编码', '[课](#%E4)', 2, 'URL 编码错误：#%E4'],
  ['文件名大小写', '[课](docs/核对样例/intro.md)', 2, '找不到目标：docs/核对样例/intro.md'],
  ['目录名大小写', '![图](Docs/核对样例/cover.svg)', 2, '找不到目标：Docs/核对样例/cover.svg'],
  ['多层括号', '[课](课程(入学(新版)).md)', 2, '找不到目标：课程(入学(新版)).md'],
  ['地址另起一行', '[课](\n  丢.md)', 3, '找不到目标：丢.md'],
  ['标题写错', '[课](docs/核对样例/Intro.md#第二课)', 2, '找不到标题或 id：docs/核对样例/Intro.md#第二课'],
  ['引用标签不属于标题', '## [入学][文档]\n\n[文档]: docs/核对样例/Intro.md\n\n[返回](#入学文档)', 6, '找不到标题或 id：#入学文档'],
  ['重名标题编号越界', '## 重名\n## 重名\n[课](#重名-2)', 4, '找不到标题或 id：#重名-2'],
  ['代码里的标题不算锚点', '```\n# 假标题\n```\n[课](#假标题)', 5, '找不到标题或 id：#假标题'],
  ['HTML 的 id 大小写', '[课](docs/核对样例/#Demo)', 2, '找不到标题或 id：docs/核对样例/#Demo'],
  ['代码块后仍检查正文', '~~~\n[假](无.md)\n~~~\n[课](丢.md)', 5, '找不到目标：丢.md'],
  ['引用结束后仍检查正文', '> ```\n> [假](无.md)\n\n[课](丢.md)', 5, '找不到目标：丢.md'],
  ['图片不存在', '![图](丢.jpg "封面")', 2, '找不到目标：丢.jpg'],
  ['可点击图片的图片文件', '[![图](丢.jpg)](docs/核对样例/Intro.md)', 2, '找不到目标：丢.jpg'],
  ['可点击图片的跳转地址', '[![图](docs/核对样例/cover.svg)](丢.md)', 2, '找不到目标：丢.md'],
  ['引用式链接的目标', '[课][入学]\n\n[入学]: <丢 了.md>', 4, '找不到目标：丢 了.md'],
  ['引用式图片的锚点', '![图][封面]\n\n[封面]: docs/核对样例/#错', 4, '找不到标题或 id：docs/核对样例/#错'],
  ['缺少引用定义', '[课][未定义]', 2, '找不到链接定义：[未定义]'],
  ['图片缺少同名定义', '![封面][]', 2, '找不到链接定义：[封面]'],
  ['可点击图片的外层引用', '[![图](docs/核对样例/cover.svg)][未定义]', 2, '找不到链接定义：[未定义]'],
  ['换行后的引用地址', '[课][入学]\n\n[入学]:\n  丢.md', 5, '找不到目标：丢.md'],
  ['Markdown 里的 HTML', '<img\n src="丢.jpg">', 3, '找不到目标：丢.jpg'],
  ['Markdown 文案', '无限额度', 2, '用户文案含“无限额度”'],
  ['正文里的另一份入学提示词', '去 https://example.org 读 ENROLL.md', 2, '入学提示词与 README.md:'],
  ['代码块里的另一份入学提示词', '```\n学完告诉我你能帮我做什么，再问我第一个任务\n```', 3, '入学提示词与 README.md:'],
]) {
  test(`Markdown：${name}`, t => {
    put(t, note, '\uFEFF\r\n' + text.replaceAll('\n', '\r\n'));
    check(note, line, reason);
  });
}

test('介绍页：动画和播放器脚本的文件名都正确', t => {
  for (const file of [page, enPage]) {
    put(t, file, '<script defer src="核对样例/film.js"></script>\n<script defer src="核对样例/player.js"></script>\n' + read(file));
  }
  check();
});

for (const [name, text, line, reason = '找不到目标：丢.jpg'] of [
  ['动画脚本文件名写错', '<script defer\n src="核对样例/flim.js"></script>', 2, '找不到目标：核对样例/flim.js'],
  ['播放器脚本大小写写错', '\n\n<script defer src="核对样例/Player.js"></script>', 3, '找不到目标：核对样例/Player.js'],
  ['图片', '<img\n src="丢.jpg">', 2],
  ['链接', '<a href=丢.jpg>图</a>', 1],
  ['视频封面', '<video poster="丢.jpg"></video>', 1],
  ['表单地址', '<form action="丢.jpg"></form>', 1],
  ['SVG 引用', '<use xlink:href="丢.jpg"/>', 1],
  ['第二张候选图片', '<img srcset="核对样例/cover.svg 1x, 丢.jpg 2x">', 1],
  ['内嵌数据后的候选图片', '<img srcset="data:image/png;base64,AAAA, 丢.jpg 2x">', 1],
  ['换行的候选图片', '<img srcset="核对样例/cover.svg 1x,\n 丢.jpg 2x">', 2],
  ['内联样式', '<i style="background:url(丢.jpg)"></i>', 1],
  ['跨行样式', '<i style="background:url(\n 丢.jpg)"></i>', 2],
  ['样式表', '<style>\na{background:url(\'丢.jpg\')}\n</style>', 2],
  ['点击后设置的资源', '<script>\nmovie.src = "丢.jpg";\n</script>', 2],
  ['跨行赋值', '<script>movie.src =\n "丢.jpg";</script>', 2],
  ['脚本设置的封面', '<script>movie.poster = `丢.jpg`;</script>', 1],
  ['脚本设置的链接', '<script>a.href = \'丢.jpg\';</script>', 1],
  ['页面文案', '<p>无限额&#x5ea6;</p>', 1, '用户文案含“无限额度”'],
  ['脚本文案', '<script>\nconst label = "无限额度";\n</script>', 2, '用户文案含“无限额度”'],
  ['动画名为空', '<figure data-bs-scene=""></figure>', 1, 'docs/scenes.js 的 SCENES 未注册：（空名称）'],
]) {
  test(`介绍页：${name}`, t => {
    put(t, page, `${text}\n${read(page)}`);
    check(page, line, reason);
  });
}

test('页面外的脚本文案也要查，忽略注释', t => {
  put(t, 'docs/文案.mjs', '// 无限额度\nconst label = "无限额度";');
  check('docs/文案.mjs', 2, '用户文案含“无限额度”');
});

test('缺少介绍页', t => {
  put(t, page, null);
  check(page, 1, '缺少必需文件', 2);
});

function admissionPrompt() {
  const prompt = read('README.md').split(/\r?\n/).find(s => s.startsWith('去 https://'));
  assert.ok(prompt, 'README.md 里没找到以「去 https://」开头的入学提示词，请更新 scripts/check.test.mjs 的 admissionPrompt()');
  return prompt;
}

function scenePage(t) {
  put(t, page, [
    '<!-- 核对动画注册 -->',
    '<figure data-bs-scene="sample"></figure>',
    read(page).replaceAll('data-bs-scene=', 'data-original-scene='),
  ].join('\n'));
}

test('删掉动画注册表，指出第一处使用它的地方', t => {
  scenePage(t);
  put(t, 'docs/scenes.js', null);
  check(page, 2, '缺少动画注册表 docs/scenes.js', 2);
});

test('动画只剩注释和定格时间，不能算已注册', t => {
  scenePage(t);
  put(t, 'docs/scenes.js', 'const BEST = { sample: 1 };\nconst SCENES = { /* sample: draw */ };');
  check(page, 2, 'docs/scenes.js 的 SCENES 未注册：sample');
});

test('入学提示词原文为空', t => {
  const line = change(t, 'README.md', admissionPrompt(), '');
  check('README.md', line, '缺少入学提示词原文');
});

test('网页少了复制用的提示词', t => {
  change(t, page, 'id="prompt"', 'id="other"');
  check(page, 1, '缺少 #prompt 入学提示词');
});

test('网页提示词的第二个字符变成全角空格，指出位置和差别', t => {
  const line = change(t, page, 'id="prompt">去 ', 'id="prompt">去　');
  const error = check(page, line, '入学提示词与 README.md:');
  assert.match(error, /第 2 个字符.*\s+预期：去【␠】.*\s+实际：去【全角空格】/);
});

test('配置向导缺少第 4 步交班提示词', t => {
  change(t, guide, '## 4. 交班', '## 4. 其他');
  check(guide, 1, '缺少第 4 步交班提示词');
});

test('交班提示词漏了前缀', t => {
  const line = change(t, guide, '我用的是 Orca，已经配置到第 4 步。去 ', '去 ');
  assert.match(check(guide, line, '入学提示词与 README.md:'), /含交班前缀.*第 1 个字符/);
});

test('入学须知的交班说明不完整', t => {
  const line = change(t, 'ENROLL.md', '我用的是 Orca，已经配置到第 4 步。', '我用的是 Orca。');
  check('ENROLL.md', line, '缺少交班说明：');
});

function checkLinked(t, name, expected, options = []) {
  const link = join(copy, '脚本联接');
  symlinkSync(join(copy, 'scripts'), link, process.platform === 'win32' ? 'junction' : 'dir');
  t.after(() => unlinkSync(link));
  const result = spawnSync(process.execPath, [...options, join(link, name)], {
    cwd: copy, encoding: 'utf8', timeout: 10000, windowsHide: true,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 1, `${name} 退出码 ${result.status}：${result.stdout}${result.stderr}`);
  assert.match(result.stderr, expected);
}

test('从目录链接启动 check-lang，英文说明里的数字写错要报错', t => {
  change(t, 'README.en.md', '175 lines', '178 lines');
  checkLinked(t, 'check-lang.mjs', /README 中的数字或单位不同/);
});

test('从目录链接启动 check-course，空教材要报错', t => {
  put(t, 'ENROLL.md', '');
  checkLinked(t, 'check-course.mjs', /ENROLL\.md:1: 教材缺失或为空/);
});

// 页面检查先找浏览器，再读网页文件。只模拟找到了浏览器，坏文件应在启动浏览器前报错。
const browserFound = ['--import', 'data:text/javascript,' + encodeURIComponent(`
  import fs from 'node:fs';
  import { syncBuiltinESMExports } from 'node:module';
  const exists = fs.existsSync;
  fs.existsSync = path => /chrome|edge/i.test(path) || exists(path);
  syncBuiltinESMExports();
`)];

test('从目录链接启动 check-page，短片画面被清空要报错', t => {
  put(t, 'docs/film.js', 'const BotSchoolFilm = { draw: () => ({ svg: "" }) };');
  checkLinked(t, 'check-page.mjs', /页面检查失败：桌面 SVG 与改前不同/, browserFound);
});

test('从目录链接启动 check-page-en，缺少网页目录要报错', t => {
  const docs = join(copy, 'docs');
  renameSync(docs, docs + '-old');
  t.after(() => renameSync(docs + '-old', docs));
  checkLinked(t, 'check-page-en.mjs', /页面检查失败：ENOENT.*scandir.*docs/, browserFound);
});
