// node --test scripts/doctor-pack.test.mjs：使用随 Node.js 安装的 npm 和 npx，不访问包仓库。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const windows = process.platform === 'win32';
const nodeDir = dirname(process.execPath);

test('本地 npm 包：两个空缓存离线运行，检查和原来的 codex 安装入口各用各的命令', t => {
  const root = mkdtempSync(join(realpathSync.native(tmpdir()), 'botschool-pack-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  const home = join(root, 'home');
  mkdirSync(home);
  // 阻止 npm 向上查找本地项目，确保运行的是压缩包里的命令。
  writeFileSync(join(root, 'package.json'), '{"name":"empty-consumer","private":true}');
  const system = windows ? join(process.env.SystemRoot, 'System32') : '/usr/bin';
  const env = {
    HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home, TEMP: root, TMP: root, TMPDIR: root,
    PATH: [nodeDir, system, ...(windows ? [] : ['/bin', '/usr/local/bin'])].join(delimiter),
    ...(windows ? { SystemRoot: process.env.SystemRoot, ComSpec: join(system, 'cmd.exe') } : {}),
    npm_config_userconfig: join(root, 'user-config'), npm_config_globalconfig: join(root, 'global-config'),
    npm_config_prefix: join(root, 'prefix'), npm_config_offline: 'true', npm_config_ignore_scripts: 'true',
    npm_config_audit: 'false', npm_config_update_notifier: 'false', npm_config_fund: 'false',
  };
  // npx 查找全局包时，Windows 用 prefix，macOS 和 Linux 用 prefix/lib。
  mkdirSync(join(env.npm_config_prefix, 'lib'), { recursive: true });
  function run(name, args, cache, cwd = root) {
    // Windows 上直接交给 node 启动 npm 自带的脚本，包里的 .cmd 仍由 npx 实际调用。
    const cli = join(nodeDir, 'node_modules/npm/bin', `${name}-cli.js`);
    const result = spawnSync(windows ? process.execPath : name, windows ? [cli, ...args] : args, {
      cwd, env: { ...env, npm_config_cache: cache }, windowsHide: true, encoding: 'utf8', timeout: 30000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr + result.stdout);
    return result.stdout;
  }
  const [pack] = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', root], join(root, 'pack'), repo));
  const tarball = `./${pack.filename}`;
  function npx(bin, args) {
    const cache = join(root, `cache-${bin}`);
    assert.ok(!existsSync(cache));
    const output = run('npx', ['--offline', '--yes', ...args], cache);
    const dir = join(cache, '_npx');
    const [id] = readdirSync(dir);
    const modules = join(dir, id, 'node_modules');
    const entry = join(modules, '.bin', bin);
    if (windows) assert.ok(lstatSync(entry + '.cmd').isFile());
    else {
      assert.ok(lstatSync(entry).isSymbolicLink());
      const script = bin === 'botschool' ? 'install.mjs' : 'doctor.mjs';
      assert.equal(realpathSync(entry), realpathSync(join(modules, 'botschool/scripts', script)));
    }
    return output;
  }
  const report = JSON.parse(npx('botschool-doctor', [`--package=${tarball}`, 'botschool-doctor', '--json']));
  assert.equal(report.tools.node.version, process.versions.node);
  for (const id of ['openclaw', 'workbuddy', 'cursor', 'gemini-cli', 'copilot-cli']) {
    assert.ok(report.tools[id].installUrl.startsWith('https://'));
    assert.equal(report.buildTeam[id].status, 'missing');
  }
  assert.equal(report.buildTeam.codex.status, 'missing');
  const skill = join(home, '.agents/skills/build-team/SKILL.md');
  assert.ok(!existsSync(skill));
  // 在 Windows 上也核对 npm 10 在 macOS、Linux 上会查找的目录。
  assert.ok(lstatSync(join(env.npm_config_prefix, 'lib')).isDirectory());
  assert.match(npx('botschool', [tarball, 'codex']), /已安装或更新/);
  assert.ok(lstatSync(skill).isFile());
  t.diagnostic(`${process.platform}：${pack.filename}，两个 ${windows ? '.cmd' : '符号链接'} 入口均已启动`);
});
