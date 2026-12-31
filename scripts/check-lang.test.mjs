// node --test scripts/check-lang.test.mjs。所有改写都发生在系统临时目录。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkLang } from './check-lang.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const tempRoot = realpathSync.native(tmpdir());
const tmp = mkdtempSync(join(tempRoot, 'botschool-lang-'));
after(() => rmSync(tmp, { recursive: true, force: true, maxRetries: 3 }));
const zh = 'README.md', en = 'README.en.md', cnPage = 'docs/index.html', enPage = 'docs/en.html';
const files = [zh, en, cnPage, enPage, 'docs/page.js', 'scripts/check-lang.mjs'];
// 平台说明要读标题，其余链接目标只看文件名和大小写。
for (const dir of ['', 'docs', 'scripts', 'course', 'platforms', 'build-team', 'channels', 'channels/ask-dot', 'templates/lead-bot-team']) {
  mkdirSync(join(tmp, dir), { recursive: true });
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (dir === 'platforms' && entry.name.endsWith('.md')) copyFileSync(join(root, dir, entry.name), join(tmp, dir, entry.name));
    else if (/(?:\.(?:md|js|css|png)|^LICENSE)$/.test(entry.name)) writeFileSync(join(tmp, dir, entry.name), '');
  }
}
for (const file of files) copyFileSync(join(root, file), join(tmp, file));

function change(file, from, to, check) {
  const path = join(tmp, file), original = readFileSync(path, 'utf8');
  const altered = original.replace(from, to);
  assert.notEqual(altered, original, `没有找到测试要改的文字：${file} ${from}`);
  try {
    writeFileSync(path, altered);
    const offset = typeof from === 'string' ? original.indexOf(from) : original.search(from);
    check(checkLang(tmp).join('\n'), original.slice(0, offset).split('\n').length);
  } finally {
    writeFileSync(path, original);
  }
}
function reject(file, from, to, expected) {
  change(file, from, to, output => assert.match(output, expected, `${file} 改成 ${to} 后，实际输出：${output}`));
}

test('仓库和临时副本都通过，检查时不依赖当前目录', () => {
  assert.deepEqual(checkLang(), []);
  assert.deepEqual(checkLang(tmp), []);
});

test('版本、下载地址、命令和参数；命令行报出双方行号、原文并返回失败', () => {
  change(en, /v\d+\.\d+\.\d+\.tar\.gz/, 'v99.8.7.tar.gz', (output, line) => {
    assert.match(output, /README\.md:\d+：npx .*\/v\d+\.\d+\.\d+\.tar\.gz codex/);
    assert.ok(output.includes(`${en}:${line}：npx `) && output.includes('v99.8.7.tar.gz'));
    const cli = spawnSync(process.execPath, [join(tmp, 'scripts/check-lang.mjs')], { cwd: tempRoot, encoding: 'utf8' });
    assert.equal(cli.status, 1);
    assert.ok(cli.stderr.includes(output));
  });
  reject(enPage, '/botschool/archive/', '/other/archive/', /下载地址/);
  reject(zh, '.tar.gz codex', '.tar.gz opencode', /安装命令/);
  reject(en, '--dry-run', '--preview', /安装选项/);
});

test('入学仓库、文件名、平台名单和组队方式', () => {
  reject(en, 'Go to https://github.com/shiyimingcqu/', 'Go to https://github.com/another/', /仓库地址/);
  reject(cnPage, 'ENROLL.md', 'START.md', /文件名/);
  reject(en, '[WorkBuddy]', '[OtherBot]', /支持的平台/);
  reject(en, "OpenClaw's official docs", "OtherBot's official docs", /对比表下方/);
  reject(zh, '反重力换成', '其他平台换成', /手动安装的平台/);
  reject(zh, /^\| \[反重力\].*$/m, '', /支持的平台/);
  reject(enPage, 'Antigravity, OpenCode', 'Antigravity, WorkBuddy', /临时组队/);
});

test('两份对比表逐格检查，也查缺行、空格和有条件支持', () => {
  reject(en, '| Yes | Yes |', '| Yes | No |', /第 1 项、第 3 列/);
  reject(enPage, '<td>Yes</td>', '<td>No</td>', /第 1 项、第 2 列/);
  reject(cnPage, '靠主对话转达', '能', /第 3 项、第 3 列/);
  reject(enPage, 'No connection yet', '', /第 4 项、第 3 列/);
  reject(zh, '能，目前限 Windows', '能', /第 4 项、第 2 列/);
  reject(enPage, /<tr><th scope="row">Keep helpers.*<\/tr>/, '', /对比表行数/);
});

test('教材、时间、用量单位、问题数、模型和演示人数', () => {
  reject(enPage, 'six lessons', 'seven lessons', /教材课数/);
  reject(zh, /^\| \[6 复盘\].*$/m, '', /课程表行数/);
  reject(zh, '8 分半', '7 分半', /数字或单位/);
  reject(cnPage, '61 秒', '16 秒', /短片时长/);
  reject(en, '175 lines', '176 lines', /数字或单位/);
  reject(enPage, '100+', '200+', /数字或单位/);
  reject(en, '30 billion', '30 million', /数字或单位/);
  reject(cnPage, '300 亿', '30 亿', /数字或单位/);
  reject(en, 'four things first', 'five things first', /数字或单位/);
  reject(enPage, 'six GPT-6.2', 'seven GPT-6.2', /数字或单位/);
  reject(en, 'GPT-6.2', 'GPT-6.3', /数字或单位/);
  reject('docs/page.js', '50 stores', '40 stores', /演示里的数字/);
  reject('docs/page.js', '${team.length} helpers', '10 helpers', /演示里的数字/);
});

test('安装和页面测试的最低 Node.js 版本、Windows、Codex CLI 和限额', () => {
  reject(en, 'Node.js 22.4', 'Node.js 22.3', /Node.js/);
  reject(enPage, 'Node.js 20', 'Node.js 18', /Node.js/);
  reject(en, 'Node.js 20 or newer', 'Node.js 20 or older', /Node.js/);
  reject(enPage, 'Windows PC', 'Linux PC', /使用条件/);
  reject(en, 'a Windows computer', 'a computer', /使用条件/);
  reject(enPage, 'the Codex CLI', 'another tool', /使用条件/);
  reject(enPage, 'ChatGPT plan', 'free plan', /使用条件/);
  reject(enPage, 'its own daily limit', 'no daily limit', /使用条件/);
  reject(enPage, 'up to 30 billion', 'at least 30 billion', /数字或单位/);
});

test('改到另一个真实文件也要报错；检查语言切换和过期例外', () => {
  reject(en, 'channels/muse.md', 'platforms/orca.md', /链接指向不同/);
  reject(en, 'course/1-接任务.md', 'course/2-定架构.md', /教材链接/);
  reject(enPage, 'page.js', 'cast.js', /链接指向不同/);
  reject(cnPage, 'href="en.html"', 'href="index.html"', /导航语言切换/);
  reject(enPage, 'href="index.html"', 'href="en.html"', /导航语言切换/);
  reject(en, '[中文](README.md)', '', /例外已过期.*中文版/);
  reject(enPage, '#optional-install-the-team-building-skill-yourself-first', '#status', /例外已过期.*安装步骤/);
});

test('缺英文页时说明恢复方法，仍能抓到 README 和中文页的错误', () => {
  const path = join(tmp, enPage);
  rmSync(path);
  try {
    const issues = checkLang(tmp);
    assert.equal(issues.length, 1);
    assert.match(issues[0], /docs\/en.html.*缺少英文介绍页.*恢复.*check-lang.mjs/);
    reject(en, '175 lines', '178 lines', /README 中的数字/);
    reject(cnPage, 'zh_CN', 'en_US', /og:locale/);
  } finally {
    copyFileSync(join(root, enPage), path);
  }
});

test('新增平台未写进两份文档时分别提醒；列表从目录读取，不把配置向导算成平台', () => {
  const file = join(tmp, 'platforms/example-cli.md');
  writeFileSync(file, '# Example CLI\n');
  try {
    const issues = checkLang(tmp);
    for (const doc of [zh, en]) {
      const own = issues.filter(s => s.includes(`${doc}:`) && s.includes('platforms/example-cli.md'));
      assert.equal(own.length, 2);
      assert.match(own.join('\n'), /平台表/);
      assert.match(own.join('\n'), /安装说明/);
    }
    assert.equal(issues.length, 4);
    change(en, '[Cursor](platforms/cursor.md)', '[Example CLI](platforms/example-cli.md), $&', output => {
      assert.doesNotMatch(output, /平台表[^\n]*\n[^\n]*example-cli.md[^\n]*\n  README\.en\.md/);
      assert.match(output, /平台表[^\n]*\n[^\n]*example-cli.md[^\n]*\n  README\.md/);
    });
  } finally { rmSync(file); }
});

test('同一行的多个平台、安装参数和环境检查的十个平台分别核对', () => {
  reject(en, ', [Gemini CLI](platforms/gemini-cli.md)', '', /平台表/);
  reject(zh, '、[GitHub Copilot CLI](platforms/copilot-cli.md)', '', /平台表/);
  reject(en, '`cursor`', '`curser`', /安装说明/);
  reject(en, 'one platform: Claude Code', 'one platform: Cursor', /环境检查/);
  reject(en, 'ten platforms,', 'five platforms,', /数字或单位/);
  reject(zh, '只用其中一个', '只用其中两个', /数字或单位/);
  change(en, 'the bot\'s home folder', 'your local bot folder', output => assert.equal(output, ''));
});

test('页头语言、标题、简介、互指地址、分享图和卡片类型', () => {
  reject(enPage, '<html lang="en">', '<html lang="zh-CN">', /语言标记/);
  reject(cnPage, /<title>.*<\/title>/, '', /标题/);
  reject(enPage, /<meta name="description".*>/, '', /description/);
  reject(cnPage, /hreflang="en" href="[^"]+"/, 'hreflang="en" href="wrong.html"', /hreflang=en/);
  reject(enPage, 'share-en.png', 'share-zh.png', /og:image/);
  reject(cnPage, 'summary_large_image', 'none', /twitter:card/);
});

test('换译法、语序、计量单位、编码或表格说法不报错', () => {
  for (const [file, from, to] of [
    [en, 'Learn how to lead a team from it.', 'Use this guide to learn how to run a team.'],
    [enPage, /Go to (https:\/\/[^ ]+) and read ENROLL.md\./, 'Read ENROLL.md at $1.'],
    [en, '8.5 minutes', '510 seconds'], [enPage, '30 billion tokens', '30,000 million tokens'],
    [enPage, '100+ assignments', 'More than 100 tasks'], [en, 'six lessons', '6 lessons'],
    [enPage, 'Most helpers are temporary', 'Helpers leave after the task'],
    [en, '| Yes | Yes |', '| Supported | Available |'], [en, 'the lead bot\'s home folder', 'your bot directory'],
    [enPage, 'use temporary helpers', 'work with short-lived agents'],
    [enPage, /%E8%AF%95%E8%AF%BE%E8%AE%B0%E5%BD%95/, '试课记录'],
  ]) change(file, from, to, output => assert.equal(output, ''));
});
