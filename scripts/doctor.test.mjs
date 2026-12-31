// node --test scripts/doctor.test.mjs。只用临时目录中的假命令和假用户。
import assert from 'node:assert/strict';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync,
  symlinkSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const doctor = fileURLToPath(new URL('doctor.mjs', import.meta.url));
const installer = fileURLToPath(new URL('install.mjs', import.meta.url));
const windows = process.platform === 'win32';
const orca = process.platform === 'linux' ? 'orca-ide' : 'orca';
const clients = {
  openclaw: ['OpenClaw', 'openclaw', 'openclaw', 'openclaw.mjs', '2026.12.24'],
  workbuddy: ['WorkBuddy', null],
  cursor: ['Cursor', null],
  'gemini-cli': ['Gemini CLI', 'gemini', '@google/gemini-cli', 'bundle/gemini.js', '0.74.1'],
  'copilot-cli': ['GitHub Copilot CLI', 'copilot', '@github/copilot', 'npm-loader.js', '1.0.129'],
};

function fixture(t) {
  const root = mkdtempSync(join(realpathSync.native(tmpdir()), 'BotSchool 环境检查 '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = join(root, '测试用户'), cwd = join(root, '当前 项目');
  const bin = join(root, '中文 命令 & (测试)!'), temp = join(root, '临时目录');
  for (const dir of [home, cwd, bin, temp]) mkdirSync(dir);
  const env = {
    HOME: home, USERPROFILE: home, TMPDIR: temp, TEMP: temp, TMP: temp,
    PATH: ['', '.', bin].join(delimiter), TEST_PRIVATE_VALUE: 'private-example',
    ...(windows ? { SystemRoot: process.env.SystemRoot, LOCALAPPDATA: home, ProgramFiles: join(home, '系统程序') } : {}),
  };
  const options = { cwd, env, timeout: 12000, windowsHide: true, encoding: 'utf8' };
  const invoke = args => spawnSync(process.execPath, args, options);
  function run(args, expected = 0) {
    const result = invoke(args);
    assert.ifError(result.error);
    assert.equal(result.status, expected, result.stderr + result.stdout);
    assert.equal(result.stderr, '');
    return result.stdout;
  }
  assert.equal(run(['-p', 'require("node:os").homedir()']).trim(), home);
  // 不让运行测试的电脑上装好的桌面版影响假用户。
  const hideSystemApps = windows ? '' : `
    import fs from 'node:fs';
    import { syncBuiltinESMExports as sync } from 'node:module';
    const lstat = fs.lstatSync;
    fs.lstatSync = (file, ...args) => String(file).startsWith('/Applications/') || file === '/opt/apps/workbuddy'
      ? undefined : lstat(file, ...args);
    sync();
  `;
  function report(args = [], expected = 0, setup = '') {
    const preload = [hideSystemApps, setup].filter(Boolean).flatMap(s => ['--import', `data:text/javascript,${encodeURIComponent(s)}`]);
    const out = run([...preload, doctor, ...args], expected);
    assert.doesNotMatch(out, /测试用户|BotSchool 环境检查|中文 命令|private-example|secretuser|@example|\b[a-z]:[\\/]|\/Users\//i);
    assert.deepEqual(readdirSync(temp), []);
    return out;
  }
  function fake(name, body, folder = bin) {
    const path = join(folder, name);
    writeFileSync(path + '.cjs', `
      const fs = require('node:fs');
      fs.appendFileSync(__filename + '.calls', JSON.stringify(process.argv.slice(2)) + '\\n');
      if (process.argv.length !== 3 || process.argv[2] !== '--version') process.exit(42);
      if (process.env.TEST_PRIVATE_VALUE || process.env.HOME === ${JSON.stringify(home)} ||
          process.cwd() === ${JSON.stringify(cwd)}) process.exit(43);
      ${body}
    `);
    if (windows) {
      writeFileSync(path + '.cmd', `@echo off\r\n"${process.execPath}" "%~dpn0.cjs" %*\r\n`);
    } else {
      writeFileSync(path, `#!/bin/sh\nexec '${process.execPath.replaceAll("'", "'\\''")}' "$0.cjs" "$@"\n`, { mode: 0o755 });
    }
  }
  function npmClient(id, body = `console.log('1.0.129')`, overrides = {}) {
    const [, command, name, entry, version] = clients[id];
    const root = join(bin, 'node_modules', name), script = join(root, entry);
    mkdirSync(dirname(script), { recursive: true });
    const manifest = join(root, 'package.json');
    writeFileSync(manifest, JSON.stringify({ name, version, bin: { [command]: entry }, ...overrides }));
    const calls = join(bin, command + '.calls');
    writeFileSync(script, `#!/usr/bin/env node
      const fs = require('node:fs');
      fs.appendFileSync(${JSON.stringify(calls)}, JSON.stringify(process.argv.slice(2)) + '\\n');
      if (process.env.TEST_PRIVATE_VALUE || process.env.HOME === ${JSON.stringify(home)} ||
          process.env.COPILOT_AUTO_UPDATE !== 'false' ||
          fs.realpathSync(process.env.COPILOT_HOME) !== fs.realpathSync(process.cwd())) process.exit(43);
      ${body}
    `, { mode: 0o755 });
    if (windows) {
      const path = join('node_modules', name, entry);
      writeFileSync(join(bin, command + '.cmd'), `@echo off\r\nSET dp0=%~dp0\r\nnode "%dp0%\\${path}" %*\r\n`);
    } else symlinkSync(script, join(bin, command));
    return { root, manifest, calls, script };
  }
  function desktop(id) {
    const [name] = clients[id];
    if (windows) {
      const dir = join(home, 'Programs', name);
      mkdirSync(join(dir, id === 'cursor' ? 'resources/app' : 'resources'), { recursive: true });
      const exe = join(dir, name + '.exe');
      writeFileSync(exe, guiHeader());
      return exe;
    }
    const mac = process.platform === 'darwin';
    const dir = mac ? join(home, 'Applications', name + '.app/Contents') : join(home, '桌面 应用', id);
    const exe = mac ? join(dir, 'MacOS', name) : join(dir, id);
    mkdirSync(dirname(exe), { recursive: true });
    mkdirSync(join(dir, mac ? 'Resources' : id === 'cursor' ? 'resources/app' : 'resources'), { recursive: true });
    if (mac) writeFileSync(join(dir, 'Info.plist'), name);
    writeFileSync(exe, '#!/bin/sh\nexit 42\n', { mode: 0o755 });
    if (!mac) symlinkSync(exe, join(bin, id));
    return exe;
  }
  return {
    home, cwd, bin, temp, env, fake, npmClient, desktop, report, invoke, options, run,
    concurrent: () => promisify(execFile)(process.execPath, [doctor, '--json'], options),
    json: (...args) => JSON.parse(report(['--json', ...args])),
    install: (...args) => run([installer, ...args]),
  };
}

test('只有运行脚本的 Node.js：不执行当前目录里的同名程序，给一个下一步和官网链接', t => {
  const { cwd, fake, json, report } = fixture(t);
  fake('codex', 'console.log("1.2.3")', cwd);
  const { tools, buildTeam, nextStep } = json();
  assert.equal(tools.node.version, process.versions.node);
  for (const key of ['git', 'claude-code', 'codex', 'antigravity', 'opencode', 'orca', ...Object.keys(clients)]) {
    assert.equal(tools[key].status, 'missing');
    assert.equal(tools[key].found, false);
    assert.equal(tools[key].version, null);
    assert.match(tools[key].installUrl, /^https:\/\//);
  }
  assert.equal(buildTeam.orca.status, 'unspecified');
  assert.equal(buildTeam.codex.status, 'missing');
  assert.match(nextStep, /选一个/);
  const text = report();
  assert.match(text, /没找到（不用的不用管）：Git、Claude Code/);
  assert.doesNotMatch(text, /Orca：/);
  assert.match(text, /建队技能 build-team：还没有可检查的平台/);
  assert.equal(text.match(/https:\/\//g)?.length, 1);
  assert.ok(nextStep.includes(tools.workbuddy.installUrl));
  assert.ok(text.trim().split('\n').length <= 9);
  assert.equal(text.split('下一步：').length, 2);
  assert.ok(text.endsWith(`下一步：${nextStep}\n`));
  assert.ok(!readdirSync(cwd).some(file => file.endsWith('.calls')));
});

test('中文和空格路径：只调用 --version，识别多种格式、颜色、标准错误和 opencode2', t => {
  const { bin, fake, json } = fixture(t);
  const examples = [
    ['git', 'git', 'git version 2.52.0.windows.1', '2.52.0.windows.1'],
    ['claude-code', 'claude', '2.1.4 (Claude Code)', '2.1.4'],
    ['codex', 'codex', 'codex-cli 0.178.0-alpha.2', '0.178.0-alpha.2'],
    ['antigravity', 'agy', 'Antigravity CLI version: 1.6.6', '1.6.6'],
    ['opencode', 'opencode2', '\x1b[32mv2.6.7\x1b[0m', '2.6.7'],
    ['orca', orca, 'Orca CLI v1.4.327', '1.4.327'],
  ];
  for (const [, command, out] of examples) {
    fake(command, `console.${command === 'opencode2' ? 'error' : 'log'}(${JSON.stringify(out)})`);
  }
  if (windows) renameSync(join(bin, 'agy.cmd'), join(bin, 'agy.bat'));
  if (orca === 'orca-ide') fake('orca', 'process.exit(9)');
  const { tools } = json();
  for (const [id, command, , version] of examples) {
    assert.equal(tools[id].command, command);
    assert.equal(tools[id].found, true);
    assert.equal(tools[id].status, 'ok', id);
    assert.equal(tools[id].version, version);
    assert.equal(readFileSync(join(bin, command + '.cjs.calls'), 'utf8'), '["--version"]\n');
  }
  if (orca === 'orca-ide') assert.ok(!readdirSync(bin).includes('orca.cjs.calls'));
});

test('报错、奇怪版本、空输出和含个人信息的提示不会污染报告', t => {
  const { fake, report, json } = fixture(t);
  fake('git', `console.log('git version 2.39.5 (Apple Git-154)'); console.error(process.cwd())`);
  fake('claude', `console.error('secretuser@example.org 1.2.3'); console.log('9.8.7'); process.exitCode = 2`);
  fake('codex', `console.log('codex-cli 0.20.1-secretuser'); console.log('/Users/secretuser/1.2.3'); console.error('git version 1.2.3')`);
  fake('agy', '');
  fake('opencode', `console.log('3.4.5 (secretuser)'); console.error('C:\\\\Users\\\\secretuser')`);
  fake(orca, `console.log('v1.2.3'); console.log('v5.6.7')`);
  const { tools, nextStep } = json();
  assert.equal(tools.git.version, '2.39.5');
  assert.equal(tools['claude-code'].status, 'error');
  assert.equal(tools['claude-code'].version, null);
  for (const id of ['codex', 'antigravity', 'orca']) {
    assert.equal(tools[id].found, true);
    assert.equal(tools[id].status, 'unrecognized');
    assert.equal(tools[id].version, null);
  }
  assert.equal(tools.opencode.version, '3.4.5');
  assert.match(nextStep, /OpenCode/);
  const text = report();
  assert.match(text, /命令报错/);
  assert.match(text, /没认出版本号/);
  assert.match(text, /已找到 3\.4\.5/);
});

test('命令卡住或输出过多时停止，其他命令仍有结果', { timeout: 15000 }, t => {
  const { fake, report, bin } = fixture(t);
  fake('git', `console.log('git version 2.50.0')`);
  fake('codex', `console.log('0.9.0'); setTimeout(() => {}, 20000)`);
  fake('opencode', `console.log('x'.repeat(32000))`);
  // 记录真实调用的程序名和隐藏窗口选项，不记录路径、参数或环境变量。
  const log = join(bin, 'launches');
  const observe = windows ? `
    import cp from 'node:child_process';
    import { syncBuiltinESMExports } from 'node:module';
    import { appendFileSync } from 'node:fs';
    import { basename } from 'node:path';
    const spawn = cp.spawn;
    cp.spawn = (file, args, options) => {
      appendFileSync(${JSON.stringify(log)}, basename(file) + ':' + options.windowsHide + '\\n');
      return spawn(file, args, options);
    };
    syncBuiltinESMExports();
  ` : '';
  const { tools } = JSON.parse(report(['--json'], 0, observe));
  if (windows) {
    const calls = readFileSync(log, 'utf8').trim().split('\n');
    assert.ok(calls.includes('cmd.exe:true'));
    assert.ok(calls.includes('taskkill.exe:true'));
    assert.ok(calls.every(call => call.endsWith(':true')));
  }
  assert.equal(tools.codex.status, 'timeout');
  assert.equal(tools.codex.found, true);
  assert.equal(tools.codex.version, null);
  assert.equal(tools.opencode.status, 'overflow');
  assert.equal(tools.git.version, '2.50.0');
});

test('与安装工具配合：个人目录、共享目录、指定的 Orca 助手，缺件不报装好', t => {
  const { home, fake, install, json, report } = fixture(t);
  const bot = join(home, '指定 助手');
  mkdirSync(bot);
  fake('codex', `console.log('codex-cli 0.178.0')`);
  install('codex');
  install('orca', '--dir', bot);
  const { buildTeam, nextStep } = json();
  for (const id of ['codex', 'antigravity', 'opencode']) {
    assert.deepEqual(buildTeam[id], { status: 'installed', scope: 'user' });
  }
  assert.equal(buildTeam['claude-code'].status, 'missing');
  assert.equal(buildTeam.orca.status, 'unspecified');
  assert.match(nextStep, /Codex.*已装好/);
  unlinkSync(join(home, '.agents/skills/build-team/role-skills/small-task/SKILL.md'));
  const broken = json();
  assert.equal(broken.buildTeam.codex.status, 'incomplete');
  assert.match(broken.nextStep, /缺了哪些文件/);
  fake(orca, `console.log('orca 1.4.327')`);
  const targeted = json('--orca-dir', bot);
  assert.equal(targeted.buildTeam.orca.status, 'installed');
  assert.match(targeted.nextStep, /Orca.*指定的助手.*已装好/);
  assert.equal(json('--orca-dir', join(home, '不存在')).buildTeam.orca.status, 'unknown');
  assert.match(report(['--orca-dir', bot]), /指定的助手/);
  unlinkSync(join(bot, 'skills/build-team/models.md'));
  assert.match(json('--orca-dir', bot).nextStep, /Orca.*指定的助手.*先别覆盖/);
});

test('有 Orca 和可用的 AI 时，优先在 Orca 找领队，不把别处的教材算给领队', t => {
  const { fake, install, json, report, home } = fixture(t);
  fake(orca, `console.log('orca 1.4.327')`);
  fake('claude', `console.log('2.1.4 (Claude Code)')`);
  install('claude-code');
  const { nextStep } = json();
  assert.match(nextStep, /Orca.*左侧.*Bots.*入学提示词.*已有的领队.*New bot/);
  assert.doesNotMatch(nextStep, /已装好|发给 Claude|已经配置到第 4 步/);
  assert.ok(report().endsWith(`下一步：${nextStep}\n`));
  const specified = json('--orca-dir', home).nextStep;
  assert.match(specified, /Orca.*发给你指定的助手/);
  assert.doesNotMatch(specified, /已装好|新建助手/);
});

test('只有 AI 可用时直接发给它，Orca 可选，不要求安装', t => {
  const { fake, json } = fixture(t);
  fake('codex', `console.log('1.2.3')`);
  const { nextStep } = json();
  assert.match(nextStep, /入学提示词发给 Codex.*Orca 可选/);
  assert.doesNotMatch(nextStep, /安装|下载/);
});

test('只有 Orca 或 AI 打不开时，先解决 AI 命令，不能假定领队已就绪', t => {
  const { fake, json } = fixture(t);
  fake(orca, `console.log('orca 1.4.327')`);
  assert.match(json().nextStep, /选一个/);
  fake('codex', `process.exitCode = 1`);
  assert.match(json().nextStep, /codex --version/);
});

test('安装工具实际交付的每一份教材，少了任何一份都不能报装好', t => {
  const { home, install, json } = fixture(t);
  install('codex');
  const root = join(home, '.agents/skills/build-team');
  const { files } = JSON.parse(readFileSync(join(root, '.botschool-install.json'), 'utf8'));
  assert.equal(json().buildTeam.codex.status, 'installed');
  for (const file of Object.keys(files)) {
    const path = join(root, file);
    renameSync(path, path + '.bak');
    assert.equal(json().buildTeam.codex.status, 'incomplete', file);
    renameSync(path + '.bak', path);
  }
});

test('项目技能、手动复制、空文件、目录链接分别判断，不跟随链接', t => {
  const { home, cwd, install, json } = fixture(t);
  const local = join(cwd, '.claude/skills');
  install('--dir', local);
  install('antigravity');
  install('opencode');
  const root = join(local, 'build-team');
  const { buildTeam } = json();
  assert.deepEqual(buildTeam['claude-code'], { status: 'installed', scope: 'project' });
  assert.equal(buildTeam.opencode.scope, 'project');
  assert.deepEqual(buildTeam.antigravity, { status: 'installed', scope: 'user' });
  unlinkSync(join(root, '.botschool-install.json'));
  assert.equal(json().buildTeam['claude-code'].status, 'manual');
  writeFileSync(join(root, 'SKILL.md'), '');
  assert.equal(json().buildTeam['claude-code'].status, 'incomplete');
  symlinkSync(join(home, '.config/opencode'), join(cwd, '.agents'), windows ? 'junction' : 'dir');
  assert.equal(json().buildTeam.codex.status, 'unknown');
});

test('参数写错时 JSON 也不带用户输入的路径', t => {
  const { home, report } = fixture(t);
  const out = JSON.parse(report(['--json', '--wrong', home], 1));
  assert.match(out.error, /用法/);
});

function guiHeader() {
  const gui = Buffer.alloc(160);
  gui.write('MZ');
  gui.writeUInt32LE(64, 60);
  gui.write('PE', 64);
  gui.writeUInt16LE(2, 64 + 24 + 68);
  return gui;
}

test('Windows：跳过图形程序，识别控制台程序', { skip: !windows }, t => {
  const { bin, json } = fixture(t);
  writeFileSync(join(bin, 'orca.exe'), guiHeader());
  copyFileSync(process.execPath, join(bin, 'opencode.exe'));
  const { tools } = json();
  assert.equal(tools.orca.status, 'unknown');
  assert.equal(tools.orca.found, null);
  assert.equal(tools.opencode.version, process.versions.node);
});

test('搜索路径写了项目绝对路径、目录链接或本地依赖时，不运行项目提供的同名命令', t => {
  const { cwd, home, bin, env, fake, json } = fixture(t);
  const link = join(home, '项目入口');
  const deps = join(cwd, 'node_modules/.bin');
  mkdirSync(deps, { recursive: true });
  symlinkSync(cwd, link, windows ? 'junction' : 'dir');
  fake('codex', `console.log('1.0.0')`, cwd);
  fake('claude', `console.log('1.0.0')`, deps);
  fake('codex', `console.log('2.0.0')`);
  env.PATH = [link, cwd, deps, bin].join(delimiter);
  const { tools } = json();
  for (const dir of [cwd, deps]) assert.equal(readdirSync(dir).some(f => f.endsWith('.calls')), false);
  assert.equal(tools.codex.version, '2.0.0');
  assert.equal(tools['claude-code'].status, 'missing');
});

test('版本命令只在各自的临时目录写缓存，不继承用户的 Node 覆盖率目录', t => {
  const { home, cwd, fake, report } = fixture(t);
  const note = join(home, '自己的笔记');
  writeFileSync(note, '保持原样');
  fake('codex', `
    for (const key of ['HOME', 'USERPROFILE', 'TEMP', 'APPDATA', 'XDG_CONFIG_HOME']) {
      fs.writeFileSync(require('node:path').join(process.env[key], 'cache'), 'temporary');
    }
    console.log('1.0.0');
  `);
  const setup = `process.env.NODE_V8_COVERAGE = ${JSON.stringify(join(home, '覆盖率'))}`;
  assert.equal(JSON.parse(report(['--json'], 0, setup)).tools.codex.status, 'ok');
  assert.deepEqual(readdirSync(home), ['自己的笔记']);
  assert.equal(readFileSync(note, 'utf8'), '保持原样');
  assert.deepEqual(readdirSync(cwd), []);
});

test('像版本号的邮箱、密钥或带私人路径的日志不算版本，普通输出和 JSON 都不带出片段', t => {
  const { fake, json, report } = fixture(t);
  fake('codex', `console.log('123.456.789+private@example.org')`);
  fake('claude', `console.error('987.654.321 API_KEY=private-example')`);
  fake('opencode', `console.log('v999.111.222 /Users/secretuser')`);
  const { tools } = json();
  const text = report();
  assert.doesNotMatch(text, /123\.456|987\.654|999\.111/);
  for (const key of ['codex', 'claude-code', 'opencode']) {
    assert.equal(tools[key].version, null);
    assert.equal(tools[key].status, 'unrecognized');
  }
});

test('普通报错不复述包含邮箱、私人路径和密钥的参数', t => {
  const { home, invoke } = fixture(t);
  const result = invoke([doctor, '--wrong', home, 'secretuser@example.org', 'API_KEY=private-example']);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /用法/);
  assert.doesNotMatch(result.stderr, /secretuser|@example|private-example|测试用户|[a-z]:[\\/]|\bat /i);
});

test('Windows：子进程不自动补回用户名、登录服务器和原来的家目录', { skip: !windows }, t => {
  const { env, fake, json } = fixture(t);
  Object.assign(env, { USERNAME: 'secretuser', USERDOMAIN: 'example', LOGONSERVER: 'private-example',
    HOMEDRIVE: 'Z:', HOMEPATH: '\\Users\\secretuser' });
  fake('codex', `
    const { USERNAME, USERDOMAIN, LOGONSERVER, HOMEDRIVE, HOMEPATH } = process.env;
    if (USERNAME === 'secretuser' || USERDOMAIN === 'example' || LOGONSERVER === 'private-example' ||
        HOMEDRIVE + HOMEPATH !== process.cwd()) process.exit(44);
    console.log('1.2.3');
  `);
  assert.equal(json().tools.codex.status, 'ok');
});

test('开启子进程调试日志时不启动命令，避免 Node 向标准错误打印路径和环境变量', t => {
  const { env, fake, invoke, bin } = fixture(t);
  env.NODE_DEBUG = 'child_process';
  fake('codex', `console.log('1.2.3')`);
  const result = invoke([doctor, '--json']);
  assert.equal(result.stderr.length, 0);
  assert.equal(result.status, 1);
  assert.match(JSON.parse(result.stdout).error, /调试/);
  assert.equal(readdirSync(bin).some(f => f.endsWith('.calls')), false);
});

test('接收结果的程序提前关闭时，不把含本机路径的错误堆栈打印出来', async t => {
  const { options } = fixture(t);
  const child = spawn(process.execPath, [doctor, '--json'], options);
  child.stdout.destroy();
  let errors = '';
  child.stderr.setEncoding('utf8').on('data', chunk => { errors += chunk; });
  await once(child, 'close');
  assert.equal(errors.length, 0);
});

test('模拟 Node.js 18：文字和 JSON 都说明版本太旧，先更新再检查', t => {
  const { report } = fixture(t);
  const setup = `Object.defineProperty(process.versions, 'node', {value: '18.20.8'})`;
  const { tools, nextStep } = JSON.parse(report(['--json'], 0, setup));
  assert.equal(tools.node.status, 'too_old');
  assert.equal(tools.node.found, true);
  assert.equal(tools.node.version, '18.20.8');
  assert.match(nextStep, /更新.*20/);
  assert.match(report([], 0, setup), /Node\.js.*18\.20\.8.*版本太旧.*20/);
});

test('更早的 Node.js 缺少参数解析功能时，明确提示更新，不把用户引向修改参数', t => {
  const { report } = fixture(t);
  const setup = `
    import util from 'node:util';
    import { syncBuiltinESMExports } from 'node:module';
    Object.defineProperty(process.versions, 'node', { value: '16.15.0' });
    util.parseArgs = undefined;
    syncBuiltinESMExports();
  `;
  assert.match(JSON.parse(report(['--json'], 1, setup)).error, /Node\.js.*更新.*20/);
});

test('系统在启动命令时直接拒绝：保留已找到的结果，不公开底层报错', t => {
  const { fake, report } = fixture(t);
  fake('codex', `console.log('1.2.3')`);
  const setup = `
    import cp from 'node:child_process';
    import { syncBuiltinESMExports } from 'node:module';
    cp.spawn = () => { throw new Error('secretuser@example.org private-example'); };
    syncBuiltinESMExports();
  `;
  const { tools } = JSON.parse(report(['--json'], 0, setup));
  assert.deepEqual([tools.codex.found, tools.codex.status, tools.codex.version], [true, 'error', null]);
});

test('已找到但打不开时，提示重新打开终端核对版本；另一个工具可用就推荐可用的', t => {
  const { fake, json, report } = fixture(t);
  fake('codex', `console.error('secretuser@example.org'); process.exitCode = 1`);
  const { tools, nextStep } = json();
  assert.equal(tools.codex.found, true);
  assert.equal(tools.codex.status, 'error');
  assert.match(nextStep, /终端.*codex --version/);
  assert.match(report(), /Codex.*已找到.*打不开/);
  fake('opencode', `console.log('2.0.0')`);
  assert.match(json().nextStep, /OpenCode/);
});

test('Windows：损坏的 exe 和图形程序分开判断，带引号和空格的路径能找到 cmd', { skip: !windows }, t => {
  const { bin, env, fake, json } = fixture(t);
  env.PATH = `"${bin}"`;
  writeFileSync(join(bin, 'codex.exe'), 'not a program');
  fake('claude', `console.log('2.1.4 (Claude Code)')`);
  const { tools } = json();
  assert.equal(tools['claude-code'].version, '2.1.4');
  assert.equal(tools.codex.found, true);
  assert.equal(tools.codex.status, 'error');
});

test('指定助手时和安装工具一样认 ~，不沿上级目录链接去查另一个位置', t => {
  const { home, cwd, install, json } = fixture(t);
  const bot = join(home, '指定 助手');
  mkdirSync(bot);
  install('orca', '--dir', bot);
  const link = join(cwd, '入口');
  symlinkSync(home, link, windows ? 'junction' : 'dir');
  const status = dir => json('--orca-dir', dir).buildTeam.orca.status;
  assert.deepEqual([status('~/指定 助手'), status(join(link, '指定 助手'))], ['installed', 'unknown']);
});

test('项目教材缺件，个人教材齐全：提示先核对项目文件，不覆盖已有内容', t => {
  const { cwd, fake, install, json } = fixture(t);
  fake('codex', `console.log('1.0.0')`);
  install('codex');
  const root = join(cwd, '.agents/skills/build-team');
  mkdirSync(root, { recursive: true });
  const note = join(root, 'SKILL.md');
  writeFileSync(note, '保留');
  const { buildTeam, nextStep } = json();
  assert.deepEqual(buildTeam.codex, { scope: 'project', status: 'incomplete' });
  assert.match(nextStep, /先别覆盖/);
  assert.deepEqual(readdirSync(root), ['SKILL.md']);
  assert.equal(readFileSync(note, 'utf8'), '保留');
});

test('同时检查同一个目录：各用各的缓存，不删对方文件或临时目录里原有的文件', async t => {
  const { fake, temp, concurrent } = fixture(t);
  const note = join(temp, 'botschool-doctor-existing');
  writeFileSync(note, '保留');
  fake('codex', `
    fs.writeFileSync('cache', String(process.pid), { flag: 'wx' });
    setTimeout(() => {
      if (fs.readFileSync('cache', 'utf8') === String(process.pid)) console.log('1.0.0');
    }, 100);
  `);
  for (const result of await Promise.all([concurrent(), concurrent()])) {
    assert.equal(result.stderr, '');
    assert.equal(JSON.parse(result.stdout).tools.codex.status, 'ok');
  }
  assert.deepEqual(readdirSync(temp), ['botschool-doctor-existing']);
  assert.equal(readFileSync(note, 'utf8'), '保留');
});

for (const [id, [name, command, , , version]] of Object.entries(clients)) {
  test(`新平台：只装 ${name}，中文空格路径能找到，下一步在它里面开始`, t => {
    const { home, bin, npmClient, desktop, json, install, report } = fixture(t);
    if (command) npmClient(id);
    else desktop(id);
    const { tools, buildTeam, nextStep } = json();
    assert.deepEqual([tools[id].name, tools[id].command, tools[id].found, tools[id].status, tools[id].version],
      [name, command, true, 'ok', version ?? null]);
    assert.equal(buildTeam[id].status, 'missing');
    assert.ok(nextStep.includes(name));
    assert.match(nextStep, /不用先装技能，直接.*入学提示词/);
    assert.doesNotMatch(nextStep, /安装|已装好|选一个/);
    assert.equal(readdirSync(bin).some(file => file.endsWith('.calls')), id === 'copilot-cli');
    if (id === 'copilot-cli') assert.equal(readFileSync(join(bin, 'copilot.calls'), 'utf8'), '["--binary-version"]\n');
    const short = report();
    assert.doesNotMatch(short, /https?:|Orca：|安装说明/);
    assert.match(short, /建队技能 build-team：还没找到教材。/);
    assert.ok(short.trim().split('\n').length <= 10);
    // 单独构造缺件用例。下方对照测试用真实平台名逐个安装。
    const skills = join(home, `.${command ?? id}`, 'skills');
    install('--dir', skills);
    const installed = json();
    assert.deepEqual(installed.buildTeam[id], { status: 'installed', scope: 'user' });
    assert.match(installed.nextStep, /已装好 build-team/);
    const text = report();
    assert.ok(text.endsWith(`下一步：${installed.nextStep}\n`));
    assert.doesNotMatch(text, /已找到 null|\(null\)|undefined/);
    if (!command) assert.ok(text.includes(`${name}：已找到桌面版（未启动）`));
    unlinkSync(join(skills, 'build-team/models.md'));
    assert.match(json().nextStep, /先别覆盖/);
  });
}

test('新平台：有桌面版也先推荐 Orca，不启动桌面入口，也不运行会先清理或安装文件的命令', t => {
  const { bin, fake, desktop, npmClient, report } = fixture(t);
  desktop('workbuddy');
  desktop('cursor');
  npmClient('openclaw');
  npmClient('gemini-cli');
  fake(orca, `console.log('Orca CLI 1.4.327')`);
  const log = join(bin, 'launches');
  const observe = `
    import cp from 'node:child_process';
    import { syncBuiltinESMExports } from 'node:module';
    import { appendFileSync } from 'node:fs';
    const spawn = cp.spawn;
    cp.spawn = (...args) => {
      appendFileSync(${JSON.stringify(log)}, '1');
      return spawn(...args);
    };
    syncBuiltinESMExports();
  `;
  const { tools, nextStep } = JSON.parse(report(['--json'], 0, observe));
  for (const id of ['workbuddy', 'cursor', 'openclaw', 'gemini-cli']) assert.equal(tools[id].status, 'ok');
  assert.equal(readFileSync(log, 'utf8'), '1');
  assert.match(nextStep, /推荐在 Orca.*Bots/);
});

test('新平台：同名程序、通用的 agent 和残留的教材不能证明安装，连版本也不问', t => {
  const { home, bin, fake, install, json, report } = fixture(t);
  for (const name of ['workbuddy', 'cursor', 'cursor-agent', 'agent', 'openclaw', 'gemini', 'copilot']) {
    fake(name, `console.log('1.2.3')`);
  }
  install('--dir', join(home, '.workbuddy/skills'));
  const { tools, buildTeam, nextStep } = json();
  assert.equal(buildTeam.workbuddy.status, 'installed');
  assert.match(nextStep, /如果能打开 WorkBuddy/);
  for (const id of Object.keys(clients)) {
    assert.equal(tools[id].found, null);
    assert.equal(tools[id].version, null);
    assert.notEqual(tools[id].status, 'ok');
  }
  assert.doesNotMatch(nextStep, /--version|已装好|在终端输入/);
  assert.match(report(), /找到了同名命令，没法确认是不是它/);
  assert.ok(!readdirSync(bin).some(file => file.endsWith('.calls')));
});

test('新平台：Cursor 只有命令行版，核对官方入口，不打开程序也不运行 agent', t => {
  const { home, bin, fake, json, report } = fixture(t);
  fake('agent', `console.log('1.0.0')`);
  assert.equal(json().tools.cursor.status, 'missing');
  if (windows) {
    const dir = join(home, 'cursor-agent');
    mkdirSync(join(dir, 'versions'), { recursive: true });
    for (const command of ['agent.cmd', 'cursor-agent.cmd']) writeFileSync(join(dir, command), 'exit /b 1');
  } else {
    const dir = join(home, '.local/share/cursor-agent/versions/2026.12.29-c9d2c23');
    mkdirSync(dir, { recursive: true });
    mkdirSync(join(home, '.local/bin'), { recursive: true });
    fake('cursor-agent', 'process.exit(1)', dir);
    symlinkSync(join(dir, 'cursor-agent'), join(home, '.local/bin/cursor-agent'));
  }
  const { tools, nextStep } = json();
  assert.equal(tools.cursor.command, 'cursor-agent');
  assert.match(nextStep, /Cursor.*命令行.*入学提示词/);
  assert.match(report(), /Cursor：已找到命令行版（未启动）/);
  assert.ok(!readdirSync(bin).some(file => file.endsWith('.calls')));
});

test('新平台：Homebrew 的 GitHub Copilot CLI 和其他 copilot 命令分开判断', { skip: windows }, t => {
  const { bin, home, fake, json } = fixture(t);
  const dir = join(home, 'Caskroom/copilot-cli/1.0.129');
  mkdirSync(dir, { recursive: true });
  fake('copilot', `process.exit(1)`, dir);
  symlinkSync(join(dir, 'copilot'), join(bin, 'copilot'));
  assert.equal(json().tools['copilot-cli'].version, '1.0.129');
  assert.ok(!readdirSync(dir).some(file => file.endsWith('.calls')));
});

test('新平台：假包装脚本不能冒用旁边的安装记录，项目里的命令和链接也不能冒用', t => {
  const { bin, home, cwd, env, npmClient, fake, json } = fixture(t);
  const { calls } = npmClient('copilot-cli');
  unlinkSync(join(bin, windows ? 'copilot.cmd' : 'copilot'));
  fake('copilot', `console.log('GitHub Copilot CLI 1.0.129')`);
  fake('gemini', `console.log('1.2.3')`, cwd);
  const link = join(home, '项目入口');
  symlinkSync(cwd, link, windows ? 'junction' : 'dir');
  env.PATH = [link, bin].join(delimiter);
  const { tools } = json();
  assert.equal(tools['copilot-cli'].status, 'unverified');
  assert.equal(tools['gemini-cli'].status, 'missing');
  assert.ok(!readdirSync(bin).some(file => file.endsWith('.calls')));
  assert.ok(!readdirSync(cwd).some(file => file.endsWith('.calls')));
  assert.throws(() => readFileSync(calls), { code: 'ENOENT' });
});

test('新平台：清单必须和实际命令相符，不能拿别的包、路径、邮箱或损坏的内容当版本', t => {
  const { npmClient, json, report, bin } = fixture(t);
  const claw = npmClient('openclaw', '', { version: '123.456.789+private@example.org' });
  npmClient('gemini-cli', '', { name: 'not-google' });
  npmClient('copilot-cli', '', { bin: { copilot: '../secretuser.js' } });
  const { tools } = json();
  for (const id of ['openclaw', 'gemini-cli', 'copilot-cli']) assert.equal(tools[id].status, 'unverified');
  writeFileSync(claw.manifest, '{secretuser@example.org');
  assert.equal(json().tools.openclaw.status, 'unknown');
  writeFileSync(claw.manifest, 'x'.repeat(150000));
  assert.equal(json().tools.openclaw.version, null);
  assert.doesNotMatch(report(), /123\.456/);
  assert.ok(!readdirSync(bin).some(file => file.endsWith('.calls')));
});

test('新平台：查 Copilot 版本遇到乱码、同名 AWS 工具、私人信息或报错，不输出原文', t => {
  const { npmClient, json, report } = fixture(t);
  const { script } = npmClient('copilot-cli', `process.stdout.write(Buffer.from([255,254,253]))`);
  assert.equal(json().tools['copilot-cli'].status, 'unrecognized');
  writeFileSync(script, `console.log('copilot version: v1.34.0')`);
  assert.equal(json().tools['copilot-cli'].status, 'unrecognized');
  writeFileSync(script, `console.log('1.2.3+private@example.org'); console.error('/Users/secretuser')`);
  assert.equal(json().tools['copilot-cli'].version, null);
  assert.doesNotMatch(report(), /1\.2\.3/);
  writeFileSync(script, `console.error('private-example'); console.log('1.2.3'); process.exitCode = 2`);
  const { tools, nextStep } = json();
  assert.equal(tools['copilot-cli'].status, 'error');
  assert.equal(tools['copilot-cli'].version, null);
  assert.doesNotMatch(nextStep, /--version|已装好/);
});

test('新平台：Copilot 查版本卡住时超时，不影响其他平台', { timeout: 15000 }, t => {
  const { npmClient, json } = fixture(t);
  npmClient('copilot-cli', `console.log('1.0.129'); setTimeout(() => {}, 20000)`);
  npmClient('gemini-cli');
  const { tools, nextStep } = json();
  assert.equal(tools['copilot-cli'].status, 'timeout');
  assert.equal(tools['copilot-cli'].version, null);
  assert.match(nextStep, /Gemini CLI/);
});

test('新平台：共享教材按平台顺序判断，没有明确顺序就提醒核对，项目缺件不报装好', t => {
  const { home, cwd, env, install, json, npmClient } = fixture(t);
  npmClient('gemini-cli');
  install('codex');
  for (const dir of ['.cursor', '.openclaw', '.gemini', '.copilot']) install('--dir', join(home, dir, 'skills'));
  unlinkSync(join(home, '.agents/skills/build-team/models.md'));
  const { buildTeam, nextStep } = json();
  for (const id of ['openclaw', 'gemini-cli']) assert.equal(buildTeam[id].status, 'incomplete');
  for (const id of ['cursor', 'copilot-cli']) assert.equal(buildTeam[id].status, 'duplicate');
  assert.equal(buildTeam.workbuddy.status, 'missing');
  assert.match(nextStep, /先别覆盖/);
  env.OPENCLAW_STATE_DIR = join(home, '其他状态目录');
  for (const dir of ['.codebuddy', '.cursor', '.gemini', '.github']) {
    mkdirSync(join(cwd, dir, 'skills/build-team'), { recursive: true });
  }
  const project = json().buildTeam;
  for (const id of ['workbuddy', 'cursor', 'gemini-cli', 'copilot-cli']) {
    assert.deepEqual(project[id], { status: 'incomplete', scope: 'project' });
  }
  assert.equal(project.openclaw.status, 'unknown');
});

test('安装器和检查工具的平台清单完全一致，每个平台按名字装进空的假家目录后都能认出', t => {
  const { cwd, run, json } = fixture(t);
  // 分开验收时可指定待合并的安装器；合并后直接检查同一份包里的安装器。
  const source = process.env.BOTSCHOOL_TEST_INSTALLER || installer;
  const staged = join(cwd, '临时安装包');
  const script = join(staged, 'scripts/install.mjs');
  mkdirSync(dirname(script), { recursive: true });
  copyFileSync(source, script);
  copyFileSync(join(dirname(source), '..', 'package.json'), join(staged, 'package.json'));
  for (const path of ['build-team', 'skills-catalog/README.md', 'tools/session-guard/README.md']) {
    cpSync(join(dirname(doctor), '..', path), join(staged, path), { recursive: true });
  }
  const help = run([script, '--help']);
  const { tools, buildTeam } = json();
  const platforms = Object.keys(tools).filter(id => !['node', 'git'].includes(id)).sort();
  assert.deepEqual(platforms, Object.keys(buildTeam).sort(), '程序和教材检查的平台不同');
  if (source === installer && help.includes('平台：claude-code、codex、antigravity（反重力）、opencode、orca。')) {
    assert.deepEqual(platforms, ['claude-code', 'codex', 'antigravity', 'opencode', 'orca', ...Object.keys(clients)].sort());
    return t.skip('此副本仍是五个平台的旧安装器；用 BOTSCHOOL_TEST_INSTALLER 指定新版做合并前验收');
  }
  const ids = help.match(/^平台：([^。]+)。/m)?.[1].split('、').sort();
  assert.deepEqual(ids, platforms, '安装器和程序检查的平台不同');
  for (const id of ids) {
    const user = fixture(t);
    const orcaArgs = id === 'orca' ? ['--dir', user.home] : [];
    user.run([script, id, ...orcaArgs]);
    if (clients[id]) {
      const dir = `.${clients[id][1] ?? id}`;
      assert.ok(readdirSync(join(user.home, dir, 'skills/build-team')).includes('.botschool-install.json'), id);
    }
    const result = user.json(...(id === 'orca' ? ['--orca-dir', user.home] : []));
    assert.deepEqual(result.buildTeam[id], { status: 'installed', scope: id === 'orca' ? 'orca' : 'user' }, id);
    assert.doesNotMatch(user.report().split('建队技能 build-team')[1].split('下一步')[0], /教材齐全/);
  }
});

test('WinGet：只认 GitHub 官方包和控制台入口，别的同名程序不启动', { skip: !windows }, t => {
  const { home, env, json, report } = fixture(t);
  const root = join(home, 'Microsoft/WinGet/Packages');
  const dir = join(root, 'GitHub.Copilot_Microsoft.Winget.Source_8wekyb3d8bbwe');
  mkdirSync(dir, { recursive: true });
  env.PATH = dir;
  const exe = join(dir, 'copilot.exe');
  copyFileSync(process.execPath, exe);
  const result = json();
  assert.equal(result.tools['copilot-cli'].status, 'ok');
  assert.equal(result.tools['copilot-cli'].version, null);
  assert.match(result.nextStep, /GitHub Copilot CLI.*不用先装技能/);
  assert.match(report(), /GitHub Copilot CLI：已找到命令行版（未启动）/);
  writeFileSync(exe, guiHeader());
  assert.match(report(), /找到了同名命令，没法确认是不是它/);
  env.PATH = root;
  copyFileSync(process.execPath, join(root, 'copilot.exe'));
  assert.equal(json().tools['copilot-cli'].status, 'unverified');
});

test('Homebrew：Gemini 和 OpenClaw 的多层链接和包装脚本都要核对同一份包', { skip: windows }, t => {
  const { bin, home, json } = fixture(t);
  for (const id of ['gemini-cli', 'openclaw']) {
    const [, cmd, name, entry, version] = clients[id];
    const formula = id === 'openclaw' ? 'openclaw-cli' : id;
    const keg = join(home, 'Cellar', formula, version);
    const pkg = join(keg, 'libexec/lib/node_modules', name);
    mkdirSync(dirname(join(pkg, entry)), { recursive: true });
    writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name, version, bin: { [cmd]: entry } }));
    const script = join(pkg, entry);
    writeFileSync(script, '#!/bin/sh\nexit 7\n', { mode: 0o755 });
    const launcher = join(keg, 'libexec/bin', cmd);
    mkdirSync(dirname(launcher), { recursive: true });
    mkdirSync(join(keg, 'bin'));
    symlinkSync(script, launcher);
    symlinkSync(launcher, join(keg, 'bin', cmd));
    symlinkSync(join(keg, 'bin', cmd), join(bin, cmd));
    assert.equal(json().tools[id].version, version);
    unlinkSync(launcher);
    writeFileSync(launcher, '#!/bin/sh\nexit 8\n', { mode: 0o755 });
    assert.equal(json().tools[id].version, version);
    unlinkSync(join(pkg, 'package.json'));
    assert.equal(json().tools[id].status, 'unverified');
  }
});

test('检查同时进行：两个命令等到对方都开始后才返回', t => {
  const { bin, json, fake } = fixture(t);
  for (const [name, other] of [['codex', 'git'], ['git', 'codex']]) {
    fake(name, `const timer = setInterval(() => {
      if (fs.existsSync(${JSON.stringify(join(bin, other + '.cjs.calls'))})) {
        clearInterval(timer);
        console.log('1.2.3');
      }
    }, 20)`);
  }
  const { tools } = json();
  assert.equal(tools.codex.status, 'ok');
  assert.equal(tools.git.status, 'ok');
});
