// node --test scripts/install.test.mjs。每个用例只使用临时目录里的假用户。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync,
  readFileSync, realpathSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { materialSources } from './install.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const read = path => readFileSync(path, 'utf8');
const marker = '.botschool-install.json';

function fixture(t) {
  const home = mkdtempSync(join(realpathSync.native(tmpdir()), 'BotSchool 试课 '));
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
  return { home, cli, run, env };
}

function newerMaterials(home) {
  const newer = join(home, '新版 教材');
  for (const file of ['scripts/install.mjs', 'package.json', 'build-team', 'skills-catalog/README.md', 'tools/session-guard/README.md']) {
    cpSync(join(repo, file), join(newer, file), { recursive: true });
  }
  appendFileSync(join(newer, 'build-team/models.md'), '\n第二版');
  return newer;
}

function installed(home, cli, result) {
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const root = join(home, '已安装/build-team');
  assert.ok(read(join(root, 'SKILL.md')).length > 0, '没有装好入口');
  assert.equal(read(join(root, 'models.md')), read(join(repo, 'build-team/models.md')));
  assert.ok(existsSync(join(root, marker)), '没有安装清单');
  assert.match(cli(['--dir', dirname(root), '--check']), /检查通过/);
}

test('macOS 和 Linux：从 npm 样式的符号链接启动并核对安装结果', {
  skip: !['darwin', 'linux'].includes(process.platform) && '仅适用于 macOS 和 Linux',
}, t => {
  const { home, cli, run } = fixture(t);
  const bin = join(home, 'node_modules/.bin/botschool');
  mkdirSync(dirname(bin), { recursive: true });
  symlinkSync(join(repo, 'scripts/install.mjs'), bin);
  installed(home, cli, run([bin, '--dir', join(home, '已安装')]));
});

test('Windows：从目录联接启动并核对安装结果', {
  skip: process.platform !== 'win32' && '仅适用于 Windows',
}, t => {
  const { home, cli, run } = fixture(t);
  const link = join(home, '教材联接');
  symlinkSync(repo, link, 'junction');
  installed(home, cli, run([join(link, 'scripts/install.mjs'), '--dir', join(home, '已安装')]));
});

test('npm pack 打包后，在空缓存里用 npx 离线安装并核对教材', t => {
  const { home, cli, env } = fixture(t);
  Object.assign(env, {
    npm_config_offline: 'true', npm_config_cache: join(home, '缓存'), npm_config_prefix: join(home, 'prefix'),
    npm_config_userconfig: join(home, 'empty.npmrc'), npm_config_globalconfig: join(home, 'global.npmrc'),
    npm_config_ignore_scripts: 'true', npm_config_audit: 'false', npm_config_update_notifier: 'false',
  });
  mkdirSync(join(env.npm_config_prefix, 'lib'), { recursive: true });
  function npm(tool, args) {
    const options = { cwd: home, env, encoding: 'utf8' };
    // Windows 的 .cmd 需要经命令解释器启动。直接运行 Node 自带的 npm 和 npx 入口。
    if (process.platform === 'win32') {
      const script = join(dirname(process.execPath), `node_modules/npm/bin/${tool}-cli.js`);
      return spawnSync(process.execPath, [script, ...args], options);
    }
    return spawnSync(tool, args, options);
  }
  const packed = npm('npm', ['pack', '--offline', '--json', repo]);
  if (packed.error) throw packed.error;
  assert.equal(packed.status, 0, packed.stdout + packed.stderr);
  const [{ filename, files }] = JSON.parse(packed.stdout);
  const paths = files.map(file => file.path);
  // 除 npm 自动附带的说明和许可证，只允许三个命令入口、检查方案用的领队模板和清单里的教材。
  assert.deepEqual(paths.filter(path => !['package.json', 'LICENSE', 'README.md', 'README.en.md'].includes(path)).sort(),
    ['scripts/install.mjs', 'scripts/doctor.mjs', 'scripts/plan-check.mjs', 'templates/lead-bot-team/SKILL.md', ...materialSources].sort());
  const tarball = readdirSync(home).find(file => file.endsWith('.tgz'));
  assert.ok(tarball, '没有生成 npm 安装包');
  assert.equal(tarball, filename);
  // 在 Windows 上也核对 npm 10 在 macOS、Linux 上会查找的目录。
  assert.ok(lstatSync(join(env.npm_config_prefix, 'lib')).isDirectory());
  const result = npm('npx', ['--offline', '--yes', `./${tarball}`, '--dir', join(home, '已安装')]);
  installed(home, cli, result);
  // 直接复制 build-team 时用短说明；从包里安装时同一位置应是完整说明。
  const guard = 'tools/session-guard/README.md';
  assert.deepEqual(paths.filter(file => file.endsWith(guard)), [guard]);
  const guide = read(join(home, '已安装/build-team', guard));
  assert.ok(guide.endsWith(read(join(repo, guard))));
  assert.ok(!guide.includes(read(join(repo, 'build-team', guard))));
});

const morePlatforms = {
  openclaw: '.openclaw/skills', workbuddy: '.workbuddy/skills', cursor: '.cursor/skills',
  'gemini-cli': '.gemini/skills', 'copilot-cli': '.copilot/skills',
};

for (const [platform, folder] of Object.entries({
  'claude-code': '.claude/skills', codex: '.agents/skills',
  antigravity: '.gemini/config/skills', opencode: '.config/opencode/skills',
  ...morePlatforms,
})) {
  test(`${platform}：在含中文和空格的假家目录安装、核对引用、检查、卸载`, t => {
    const { home, cli } = fixture(t);
    const root = join(home, folder, 'build-team');
    assert.ok(cli([platform, '--dry-run']).includes(join(root, 'SKILL.md')));
    assert.deepEqual(readdirSync(home), []);
    cli([platform]);
    assert.match(cli([platform, '--check']), /检查通过/);
    const skill = read(join(root, 'SKILL.md'));
    assert.match(skill, /^---\r?\nname: build-team\r?\ndescription: \S[^\r\n]*\r?\n---\r?\n/);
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
    assert.ok(cli([platform, '--uninstall', '--dry-run']).includes(`将删除：${join(root, 'SKILL.md')}`));
    assert.equal(read(join(root, 'SKILL.md')), skill);
    cli([platform, '--uninstall']);
    assert.ok(!existsSync(root));
  });
}

for (const [platform, folder] of Object.entries(morePlatforms)) {
  test(`${platform}：预览更新不写入，更新后检查通过，不接管用户的同名目录`, t => {
    const { home, cli } = fixture(t);
    const root = join(home, folder, 'build-team');
    const args = ['--platform', platform];
    cli(args);
    const newer = newerMaterials(home);
    const model = join(root, 'models.md');
    const before = read(model);
    assert.match(cli([...args, '--check'], 1, newer), /需要更新：models\.md/);
    assert.ok(cli([...args, '--dry-run'], 0, newer).includes(`将写入：${model}`));
    assert.equal(read(model), before);
    cli(args, 0, newer);
    assert.equal(read(model), `${before}\n第二版`);
    assert.match(cli([...args, '--check'], 0, newer), /检查通过/);
    cli([...args, '--uninstall'], 0, newer);
    mkdirSync(root);
    const mine = join(root, 'SKILL.md');
    writeFileSync(mine, '我的技能');
    for (const flags of [[], ['--dry-run'], ['--check'], ['--uninstall']]) {
      assert.match(cli([...args, ...flags], 1), /同名目录/);
      assert.deepEqual(readdirSync(root), ['SKILL.md']);
      assert.equal(read(mine), '我的技能');
    }
  });
}

test('帮助列出平台，简称和全名指向同一技能目录，--dir 可指定其他位置', t => {
  const { home, cli } = fixture(t);
  const help = cli(['--help']);
  for (const name of Object.keys(morePlatforms)) assert.ok(help.includes(name), name);
  for (const [alias, folder] of Object.entries({
    claude: '.claude/skills', gemini: '.gemini/skills', copilot: '.copilot/skills',
    'github-copilot': '.copilot/skills', 'GitHub-Copilot-CLI': '.copilot/skills',
  })) {
    assert.ok(cli([alias, '--dry-run']).includes(join(home, folder, 'build-team/SKILL.md')), alias);
  }
  const dir = join(home, '指定 工作区', 'skills');
  assert.ok(cli(['openclaw', '--dir', dir, '--dry-run']).includes(join(dir, 'build-team/SKILL.md')));
  assert.deepEqual(readdirSync(home), []);
});

test('同一台电脑装多个平台：Gemini CLI 不改反重力、共享目录和其他技能', t => {
  const { home, cli } = fixture(t);
  const skills = join(home, '.gemini/skills');
  const other = join(home, '.agents/skills/build-team/SKILL.md');
  mkdirSync(dirname(other), { recursive: true });
  writeFileSync(other, '原有的共享技能');
  mkdirSync(skills, { recursive: true });
  for (let i = 0; i < 100; i++) mkdirSync(join(skills, `我的技能 ${i}`));
  const before = readdirSync(skills);
  cli(['antigravity']);
  assert.match(cli(['gemini-cli']), /\/skills reload/);
  assert.match(cli(['gemini-cli', '--check']), /\/skills list/);
  cli(['gemini-cli', '--uninstall']);
  assert.deepEqual(readdirSync(skills), before);
  assert.equal(read(other), '原有的共享技能');
  assert.match(cli(['antigravity', '--check']), /检查通过/);
});

test('装过 Codex 旧版再装新版和检查：指明另一份、优先顺序和更新命令，不动另一份', t => {
  const { home, cli } = fixture(t);
  const newer = newerMaterials(home);
  const shared = join(home, '.agents/skills/build-team');
  assert.doesNotMatch(cli(['codex']), /另一份/);
  const snapshot = root => ['SKILL.md', 'models.md', marker].map(file => {
    const path = join(root, file);
    return [statSync(path).mtimeMs, read(path)];
  });
  const before = snapshot(shared);
  for (const [platform, priority] of [
    ['gemini-cli', /Gemini CLI 优先使用 ~\/\.agents\/skills/],
    ['openclaw', /OpenClaw 使用默认状态目录时，优先使用 ~\/\.agents\/skills/],
    ['cursor', /Cursor .*官方没写明/], ['copilot-cli', /Copilot CLI .*官方没写明/],
  ]) {
    for (const action of [[], ['--check']]) {
      const out = cli([platform, ...action], 0, newer);
      assert.ok(out.includes(join(shared, 'SKILL.md')), out);
      assert.match(out, priority);
      assert.match(out, /node scripts\/install\.mjs codex/);
      assert.deepEqual(snapshot(shared), before);
    }
    assert.match(read(join(home, morePlatforms[platform], 'build-team/models.md')), /第二版$/);
  }
  const gemini = join(home, morePlatforms['gemini-cli'], 'build-team');
  const local = snapshot(gemini);
  const reverse = cli(['codex', '--check']);
  assert.ok(reverse.includes(join(gemini, 'SKILL.md')));
  assert.match(reverse, /node scripts\/install\.mjs gemini-cli/);
  assert.deepEqual(snapshot(gemini), local);
  assert.doesNotMatch(cli(['workbuddy']), /另一份/);
  assert.doesNotMatch(cli(['gemini-cli', '--dir', dirname(shared), '--check']), /另一份/);
});

test('Windows：真实目录禁止写入时提醒检查权限和文件占用，并恢复权限', {
  skip: process.platform !== 'win32' && '仅适用于 Windows',
}, t => {
  const { home, cli } = fixture(t);
  const locked = join(home, '禁止 写入');
  const dir = join(locked, 'skills');
  mkdirSync(locked);
  const user = spawnSync('whoami.exe', ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8' });
  assert.equal(user.status, 0, user.stderr);
  const sid = user.stdout.match(/S-1-[\d-]+/)?.[0];
  assert.ok(sid, '没找到当前用户的 Windows 安全标识');
  function acl(...args) {
    const result = spawnSync('icacls.exe', [locked, ...args], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stdout + result.stderr);
  }
  let out;
  try {
    acl('/deny', `*${sid}:(W)`);
    out = cli(['cursor', '--dir', dir], 1);
    assert.ok(!existsSync(dir));
  } finally {
    acl('/remove:d', `*${sid}`);
  }
  mkdirSync(dir); // 真的可以写了，才检查报错文案
  assert.match(out, /权限.*占用/);
  assert.doesNotMatch(out, /EPERM|EACCES|EBUSY|operation not permitted/);
});

test('没有写入权限时能预览，安装失败不留下目录', {
  skip: !process.allowedNodeEnvironmentFlags.has('--permission') && '需要支持 --permission 的 Node.js',
}, t => {
  const { home, run } = fixture(t);
  const args = ['--permission', '--allow-fs-read=*', join(repo, 'scripts/install.mjs'), 'workbuddy'];
  const preview = run([...args, '--dry-run']);
  assert.equal(preview.status, 0, preview.stderr);
  assert.match(preview.stdout, /预览结束/);
  const result = run(args);
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stderr, /BotSchool：.*权限.*占用/);
  assert.deepEqual(readdirSync(home), []);
});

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
  const newer = newerMaterials(home);
  cli(['codex']);
  const role = readdirSync(join(root, 'role-skills'))[0];
  const relative = `role-skills/${role}/SKILL.md`;
  const mine = join(root, relative);
  writeFileSync(mine, '我的改动');
  writeFileSync(join(root, '笔记.md'), '我的笔记');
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
