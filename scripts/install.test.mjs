// node --test scripts/install.test.mjs。每个用例只使用临时目录里的假用户。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync,
  readFileSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const read = path => readFileSync(path, 'utf8');
const marker = '.botschool-install.json';

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), 'BotSchool 试课 '));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  const run = args => spawnSync(process.execPath, args, { cwd: home, env, encoding: 'utf8' });
  assert.equal(run(['-p', 'require("node:os").homedir()']).stdout.trim(), home);
  function cli(args, status = 0, source = repo) {
    const result = run([join(source, 'scripts/install.mjs'), ...args]);
    const output = result.stdout + result.stderr;
    assert.equal(result.status, status, output);
    return output;
  }
  return { home, cli };
}

for (const [platform, folder] of Object.entries({
  'claude-code': '.claude/skills', codex: '.agents/skills',
  antigravity: '.gemini/config/skills', opencode: '.config/opencode/skills',
})) {
  test(`${platform}：在含中文和空格的假家目录安装、核对引用、检查、卸载`, t => {
    const { home, cli } = fixture(t);
    const root = join(home, folder, 'build-team');
    cli([platform]);
    assert.match(cli([platform, '--check']), /检查通过/);
    const skill = read(join(root, 'SKILL.md'));
    for (const file of ['踩坑经验.md', 'models.md', 'roles.md', 'role-skills/', 'skills-catalog/README.md']) {
      assert.ok(skill.includes(file) && existsSync(join(root, file)), file);
    }
    for (const role of readdirSync(join(repo, 'build-team/role-skills'))) {
      const file = `role-skills/${role}/SKILL.md`;
      assert.equal(read(join(root, file)), read(join(repo, 'build-team', file)));
    }
    assert.ok(skill.includes('](skills-catalog/README.md)'));
    assert.ok(read(join(root, '踩坑经验.md')).includes('](tools/session-guard/README.md)'));
    for (const file of ['SKILL.md', '踩坑经验.md']) {
      for (const [, ref] of read(join(root, file)).matchAll(/\]\(([^)]+)\)/g)) {
        if (/^https?:/.test(ref)) continue;
        assert.ok(read(join(root, ref)).length > 0, ref);
      }
    }
    assert.deepEqual(readdirSync(dirname(root)), ['build-team']);
    cli([platform, '--uninstall']);
    assert.ok(!existsSync(root));
  });
}

test('Orca 要求指定已有 bot 家目录，只写入其 skills/build-team', t => {
  const { home, cli } = fixture(t);
  const bot = join(home, '我的 领队');
  const args = ['--platform', 'orca', '--dir', bot];
  assert.match(cli(['orca'], 1), /--dir/);
  assert.match(cli(args, 1), /已有/);
  mkdirSync(bot);
  cli(args);
  assert.match(cli([...args, '--check']), /检查通过/);
  assert.ok(existsSync(join(bot, 'skills/build-team/SKILL.md')));
  assert.deepEqual(readdirSync(bot), ['skills']);
});

test('预览和未安装检查不写目录；重复安装不重写；检查指出缺件，再装可修复', t => {
  const { home, cli } = fixture(t);
  const root = join(home, '自选 位置/build-team');
  const args = ['--dir', dirname(root)];
  const preview = cli([...args, '--dry-run']);
  assert.ok(preview.includes(join(root, 'SKILL.md')) && preview.includes(marker));
  cli([...args, '--check'], 1);
  assert.deepEqual(readdirSync(home), []);
  cli(args);
  const file = join(root, 'models.md');
  const stamp = () => [file, join(root, marker)].map(path => statSync(path).mtimeMs);
  const before = stamp();
  assert.match(cli(args), /无需写入/);
  assert.match(cli([...args, '--uninstall', '--dry-run']), /将删除/);
  assert.deepEqual(stamp(), before);
  unlinkSync(file);
  assert.match(cli([...args, '--check'], 1), /缺少文件：models\.md/);
  assert.ok(!existsSync(file));
  cli(args);
  cli([...args, '--check']);
});

test('拒绝接管同名文件夹和无效清单，安装及卸载均不动原件', t => {
  const { home, cli } = fixture(t);
  const root = join(home, 'build-team');
  const args = ['--dir', home];
  mkdirSync(root);
  const mine = join(root, 'SKILL.md');
  writeFileSync(mine, '自己的笔记');
  assert.match(cli(args, 1), /同名目录/);
  assert.deepEqual(readdirSync(root), ['SKILL.md']);
  writeFileSync(join(root, marker), '{"files":{"../outside":"abc"}}');
  for (const action of [[], ['--uninstall']]) assert.match(cli([...args, ...action], 1), /安装清单/);
  assert.equal(read(mine), '自己的笔记');
});

test('真实版本变化：更新未改文件，反复更新和卸载均保留并列出用户修改，保留额外文件', t => {
  const { home, cli } = fixture(t);
  const root = join(home, '.agents/skills/build-team');
  const newer = join(home, '新版');
  for (const file of ['scripts/install.mjs', 'build-team', 'skills-catalog/README.md', 'tools/session-guard/README.md']) {
    cpSync(join(repo, file), join(newer, file), { recursive: true });
  }
  cli(['codex']);
  const role = readdirSync(join(root, 'role-skills'))[0];
  const relative = `role-skills/${role}/SKILL.md`;
  const mine = join(root, relative);
  writeFileSync(mine, '我的改动');
  writeFileSync(join(root, '笔记.md'), '我的笔记');
  appendFileSync(join(newer, 'build-team/models.md'), '\n第二版');
  appendFileSync(join(newer, 'build-team', relative), '\n第二版');
  assert.match(cli(['codex', '--check'], 1, newer), /需要更新：models.md/);
  for (const action of [[], [], ['--uninstall']]) {
    const out = cli(['codex', ...action], 0, newer);
    assert.ok(out.includes(`保留已修改：${relative}`), out);
    assert.equal(read(mine), '我的改动');
    assert.equal(read(join(root, '笔记.md')), '我的笔记');
    if (!action.length) assert.match(read(join(root, 'models.md')), /第二版$/);
  }
  assert.ok(!existsSync(join(root, 'SKILL.md')) && !existsSync(join(root, marker)));
});

test('拒绝通过目录链接写入或删除外部文件', t => {
  const { home, cli } = fixture(t);
  const root = join(home, 'build-team');
  const outside = join(home, '其他资料');
  const args = ['--dir', home];
  cli(args);
  mkdirSync(outside);
  const target = join(root, 'role-skills');
  rmSync(target, { recursive: true });
  symlinkSync(outside, target, process.platform === 'win32' ? 'junction' : 'dir');
  for (const action of [[], ['--check'], ['--uninstall']]) assert.match(cli([...args, ...action], 1), /普通目录/);
  assert.deepEqual(readdirSync(outside), []);
  assert.ok(existsSync(join(root, 'SKILL.md')));
});

test('手动修改入口后检查报错，卸载保留入口且再次安装不接管', t => {
  const { home, cli } = fixture(t);
  const args = ['--dir', home];
  cli(args);
  const main = join(home, 'build-team/SKILL.md');
  writeFileSync(main, '我的入口');
  assert.match(cli([...args, '--check'], 1), /已修改：SKILL.md/);
  assert.match(cli(args), /保留已修改：SKILL.md/);
  assert.match(cli([...args, '--uninstall']), /保留已修改：SKILL.md/);
  assert.match(cli(args, 1), /同名目录/);
  assert.equal(read(main), '我的入口');
});

const oldFile = 'role-skills/retired/SKILL.md';
const oldText = '旧版教材';
const hash = data => createHash('sha256').update(data).digest('hex');

// 按旧版格式重算清单校验值，确保越界用例确实经过了路径校验。
function setManifest(root, files) {
  const data = { owner: 'shiyimingcqu/botschool/build-team', version: 1, files };
  const checksum = hash(JSON.stringify(data));
  writeFileSync(join(root, marker), JSON.stringify({ ...data, checksum }, null, 2) + '\n');
}

function previousVersion(t) {
  const { home, cli } = fixture(t);
  const root = join(home, 'build-team');
  const old = join(root, oldFile);
  const run = (args = [], status = 0) => cli(['--dir', home, ...args], status);
  run();
  const { files } = JSON.parse(read(join(root, marker)));
  mkdirSync(dirname(old));
  writeFileSync(old, oldText);
  files[oldFile] = hash(oldText);
  setManifest(root, files);
  return { home, root, old, files, run };
}

test('旧版多一个文件：检查指出旧文件、预览只列删除计划、更新后清理文件和空目录', t => {
  const { root, old, run } = previousVersion(t);
  const original = read(join(root, marker));
  assert.ok(run(['--check'], 1).includes(`多出的旧版文件：${oldFile}`));
  assert.ok(run(['--dry-run']).includes(`将删除：${old}`));
  assert.equal(read(join(root, marker)), original);
  assert.equal(read(old), oldText);
  assert.ok(run().includes(`已清理旧版文件：${oldFile}`));
  assert.ok(!existsSync(dirname(old)));
  assert.ok(!Object.hasOwn(JSON.parse(read(join(root, marker))).files, oldFile));
  run(['--check']);
});

test('旧版多一个文件：不更新就卸载也能清理干净', t => {
  const { root, run } = previousVersion(t);
  run(['--uninstall']);
  assert.ok(!existsSync(root));
});

test('改过的旧版文件：检查、连续更新和卸载都列出并保留', t => {
  const { root, old, run } = previousVersion(t);
  writeFileSync(old, '留给自己的笔记');
  for (const args of [['--check'], [], [], ['--uninstall']]) {
    const out = run(args, args.includes('--check') ? 1 : 0);
    assert.ok(out.includes(`已修改的旧版文件：${oldFile}`), out);
    assert.equal(read(old), '留给自己的笔记');
  }
  assert.ok(!existsSync(join(root, marker)) && !existsSync(join(root, 'SKILL.md')));
});

test('改名升级：同时新增当前文件、清理旧名、保留同目录的用户文件', t => {
  const { root, old, files, run } = previousVersion(t);
  delete files['models.md'];
  unlinkSync(join(root, 'models.md'));
  setManifest(root, files);
  const note = join(dirname(old), '我的笔记.md');
  writeFileSync(note, '留存');
  const out = run(['--dry-run']);
  assert.ok(out.includes(`将删除：${old}`) && out.includes(`将写入：${join(root, 'models.md')}`));
  run();
  run(['--check']);
  assert.equal(read(join(root, 'models.md')), read(join(repo, 'build-team/models.md')));
  assert.ok(!existsSync(old));
  assert.equal(read(note), '留存');
});

test('清单校验值正确也拒绝越界、绝对路径、反斜杠、盘符和特殊路径', t => {
  const { home, root, old, files, run } = previousVersion(t);
  const outside = join(home, 'outside.md');
  writeFileSync(outside, oldText);
  for (const bad of ['../outside.md', 'sub/../../outside.md', '/outside.md', 'C:/outside.md',
    'D:outside.md', 'dir\\outside.md', 'a/.. /x', 'x//y', 'x/./y', 'x:stream', 'NUL.md', marker]) {
    setManifest(root, { ...files, [bad]: hash(oldText) });
    const original = read(join(root, marker));
    for (const action of [[], ['--check'], ['--uninstall']]) {
      assert.match(run(action, 1), /安装清单包含不安全的路径/, bad);
    }
    assert.equal(read(join(root, marker)), original);
    assert.equal(read(outside), oldText);
    assert.equal(read(old), oldText);
    assert.ok(existsSync(join(root, 'SKILL.md')));
  }
});

test('旧版专有子目录被替换成目录链接：先停止，内外文件都不动', t => {
  const { home, root, old, run } = previousVersion(t);
  const outside = join(home, '外部 目录');
  mkdirSync(outside);
  writeFileSync(join(outside, 'SKILL.md'), oldText);
  rmSync(dirname(old), { recursive: true });
  symlinkSync(outside, dirname(old), process.platform === 'win32' ? 'junction' : 'dir');
  for (const action of [[], ['--check'], ['--uninstall']]) assert.match(run(action, 1), /普通目录/);
  assert.equal(read(join(outside, 'SKILL.md')), oldText);
  assert.ok(existsSync(join(root, 'SKILL.md')));
});
