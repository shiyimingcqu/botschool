// node --test scripts/plan-check-pack.test.mjs。只用随 Node.js 安装的 npm，在空目录离线装包。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const windows = process.platform === 'win32';
const nodeDir = dirname(process.execPath);

test('离线打包、解包，通过 botschool-plan 检查中英文方案，并保留安装命令', t => {
  const root = mkdtempSync(join(realpathSync.native(tmpdir()), 'botschool-plan-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  const home = join(root, 'home');
  mkdirSync(home);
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
  mkdirSync(env.npm_config_prefix);
  function run(command, args, status = 0, cwd = root, cache = 'consumer-cache') {
    const result = spawnSync(command, args, {
      cwd, env: { ...env, npm_config_cache: join(root, cache) }, windowsHide: true, encoding: 'utf8', timeout: 30000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, status, result.stderr + result.stdout);
    return result.stdout;
  }
  const npm = (args, ...options) => windows
    ? run(process.execPath, [join(nodeDir, 'node_modules/npm/bin/npm-cli.js'), ...args], ...options)
    : run('npm', args, ...options);
  const [pack] = JSON.parse(npm(['pack', '--json', '--pack-destination', root], 0, repo, 'pack-cache'));
  npm(['install', '--no-save', '--no-package-lock', `./${pack.filename}`]);
  const installed = join(root, 'node_modules/botschool');
  const script = join(installed, 'scripts/plan-check.mjs');
  const roles = readdirSync(join(repo, 'build-team/role-skills'), { withFileTypes: true }).filter(d => d.isDirectory());
  const files = [
    'scripts/plan-check.mjs', 'scripts/install.mjs', 'build-team/SKILL.md', 'build-team/roles.md', 'build-team/models.md',
    'templates/lead-bot-team/SKILL.md', 'skills-catalog/README.md', ...roles.map(d => `build-team/role-skills/${d.name}/SKILL.md`),
  ];
  for (const file of files) assert.deepEqual(readFileSync(join(installed, file)), readFileSync(join(repo, file)), file);
  const bin = join('node_modules', '.bin', 'botschool-plan');
  if (windows) assert.ok(lstatSync(join(root, bin + '.cmd')).isFile());
  else {
    assert.ok(lstatSync(join(root, bin)).isSymbolicLink());
    assert.equal(realpathSync(join(root, bin)), realpathSync(script));
  }
  // 走 npm 生成的入口，不能从仓库借用脚本或技能清单。
  const launch = (name, arg, status) => windows
    ? run(env.ComSpec, ['/d', '/c', `${name}.cmd`, arg], status)
    : run(join(root, name), [arg], status);
  assert.match(launch(join('node_modules', '.bin', 'botschool'), '--help'), /用法：botschool/);
  assert.match(launch(bin, '--help'), /Usage: botschool-plan/);
  const fixture = name => readFileSync(join(repo, 'scripts/fixtures/plan-check', `${name}.md`), 'utf8');
  const plan = fixture('medium-seed-bank');
  const check = (text, status) => {
    writeFileSync(join(root, 'plan.md'), text);
    const output = launch(bin, 'plan.md', status);
    assert.equal(readFileSync(join(root, 'plan.md'), 'utf8'), text);
    return output;
  };
  assert.match(check(fixture('大型-巡展'), 0), /0 处错误，0 条提醒/);
  assert.match(check(plan, 0), /0 errors, 0 warnings/);
  assert.match(check(plan.replace('lead-bot-team', 'check-packets'), 0), /Line 9 \[warning\].*check-packets/);
  assert.match(check(plan.replace('lead-bot-team | Owner', 'lead-bot-team | Moss'), 1), /Line 9 \[error\].*Moss/);
  t.diagnostic(`${process.platform}: ${pack.filename}, ${files.length} files checked, both npm commands started`);

  // Windows 未开放文件符号链接时，仍用目录联接验证通过别名启动和定位资料。
  let link = join(root, 'alias.mjs');
  try {
    symlinkSync(script, link, 'file');
    t.diagnostic('Testing a file symlink');
  } catch (e) {
    if (!windows || e.code !== 'EPERM') throw e;
    symlinkSync(dirname(script), join(root, 'alias'), 'junction');
    link = join(root, 'alias/plan-check.mjs');
    t.diagnostic('File symlink needs permission; testing a Windows directory junction');
  }
  writeFileSync(join(root, 'plan.md'), plan);
  assert.match(run(process.execPath, [link, 'plan.md']), /0 errors, 0 warnings/);
});
