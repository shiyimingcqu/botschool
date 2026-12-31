// node --test scripts/install.safety.test.mjs。只在临时假家里运行安装器副本。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync, chmodSync, copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync,
  readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, parse, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { materialSources } from './install.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const marker = '.botschool-install.json';
const note = '这是刚才保存的个人笔记';
const read = p => readFileSync(p, 'utf8');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const linkType = process.platform === 'win32' ? 'junction' : 'dir';

function snapshot(dir) {
  return Object.fromEntries(readdirSync(dir, { withFileTypes: true }).map(e => {
    const path = join(dir, e.name);
    assert.ok(!e.isSymbolicLink());
    return [e.name, e.isDirectory() ? snapshot(path) : hash(readFileSync(path))];
  }));
}

function expect(result, code = 0) {
  assert.equal(result.status, code, result.output);
  return result.output;
}

// 只给这一次运行的子进程装测试钩子。停在指定操作时，按顺序完成一次保存或运行第二个进程。
// 不靠延时猜先后；第二个进程也只用同一份临时教材、同一个假家。
function lab(t) {
  // 只展开系统临时目录的链接和 Windows 短路径。用例自己建的联接仍原样传给安装器。
  const home = mkdtempSync(join(realpathSync.native(tmpdir()), 'BS 试装 '));
  t.after(() => rmSync(home, { recursive: true, force: true, maxRetries: 2 }));
  const source = join(home, '教材');
  for (const name of ['scripts/install.mjs', 'package.json', ...materialSources]) {
    assert.ok(lstatSync(join(repo, name)).isFile());
    mkdirSync(dirname(join(source, name)), { recursive: true });
    copyFileSync(join(repo, name), join(source, name));
  }
  const dir = join(home, 'skills');
  const root = join(dir, 'build-team');
  const model = join(root, 'models.md');
  const role = join(root, 'roles.md');
  const manifest = join(root, marker);
  const entry = join(source, 'scripts/install.mjs');
  const preload = join(home, '试装.mjs');
  const env = { HOME: home, USERPROFILE: home, TMP: home, TEMP: home, TMPDIR: home };
  if (process.platform === 'win32') env.SystemRoot = process.env.SystemRoot;
  const args = ['--dir', dir];
  function run(flags = [], hook = '', target = args, nodeFlags = []) {
    writeFileSync(preload, `
      import fs from 'node:fs';
      import { homedir } from 'node:os';
      import { basename, join } from 'node:path';
      import { spawnSync } from 'node:child_process';
      import { syncBuiltinESMExports } from 'node:module';
      import assert from 'node:assert/strict';
      const home = process.cwd();
      assert.equal(homedir(), process.env.HOME);
      assert.equal(process.argv[1], join(home, '教材', 'scripts', 'install.mjs'));
      const dir = join(home, 'skills');
      const root = join(dir, 'build-team');
      const model = join(root, 'models.md');
      const note = ${JSON.stringify(note)};
      function once(method, matches, act) {
        const original = fs[method];
        let count = 0;
        fs[method] = (...args) => {
          if (!matches(++count, ...args)) return original(...args);
          fs[method] = original;
          syncBuiltinESMExports();
          fs.writeSync(2, '命中测试点：' + method + '\\n');
          return act(() => original(...args), ...args);
        };
        syncBuiltinESMExports();
      }
      function other(...flags) {
        const result = spawnSync(process.execPath, [process.argv[1], '--dir', dir, ...flags],
          { encoding: 'utf8', timeout: 10000, windowsHide: true });
        if (result.error) throw result.error;
        fs.writeSync(2, '第二个进程退出码：' + result.status + '\\n' + result.stdout + result.stderr);
      }
      ${hook}
    `);
    // 在支持权限模式的 Node 上，连“占位后立刻释放”这种短暂写入也不允许。
    if (!nodeFlags.length && process.allowedNodeEnvironmentFlags.has('--permission') &&
        flags.some(flag => flag === '--dry-run' || flag === '--check')) {
      nodeFlags = ['--permission', '--allow-fs-read=*'];
    }
    const result = spawnSync(process.execPath, [...nodeFlags, '--import', pathToFileURL(preload).href,
      entry, ...target, ...flags], { cwd: home, env, encoding: 'utf8', timeout: 20000, windowsHide: true });
    if (result.error) throw result.error;
    const output = result.stdout + result.stderr;
    assert.doesNotMatch(output, /AssertionError|ReferenceError|SyntaxError|ERR_MODULE_NOT_FOUND/);
    if (hook.includes('once(')) assert.match(output, /命中测试点/, output);
    return { status: result.status, output };
  }
  function upgrade(...names) {
    for (const file of names) appendFileSync(join(source, 'build-team', file), '\n新版教材');
  }
  return { home, source, dir, root, model, role, manifest, env, run, upgrade };
}

function retry(t, run) {
  const next = run();
  const check = run(['--check']);
  t.diagnostic(`重装退出码 ${next.status}，检查退出码 ${check.status}`);
  expect(next);
  assert.equal(check.status, 0, next.output + check.output);
}

const diskFull = `(_write, path, data, options) => {
  fs.writeFileSync(path, data.slice(0, 8), options);
  throw Object.assign(new Error('模拟磁盘满'), { code: 'ENOSPC' });
}`;

function noLinks(code) {
  return `fs.linkSync = () => {
    fs.writeSync(2, '模拟硬链接失败：${code}\\n');
    throw Object.assign(new Error('无法创建硬链接'), { code: '${code}' });
  };
  syncBuiltinESMExports();`;
}

for (const code of ['ENOTSUP', 'EPERM', 'EXDEV', 'ENOSYS']) {
  const hook = noLinks(code);
  test(`不支持硬链接 ${code}：首次安装包含清单和入口`, t => {
    const { run } = lab(t);
    // Windows 首装直接改名；在这个子进程单独走需要逐份放文件的分支。
    const out = expect(run([], `${hook}
      if (process.platform === 'win32') Object.defineProperty(process, 'platform', { value: 'linux' });`));
    assert.ok(out.includes(`模拟硬链接失败：${code}`));
    expect(run(['--check']));
  });

  test(`不支持硬链接 ${code}：更新后能检查通过`, t => {
    const { run, model, upgrade } = lab(t);
    expect(run());
    upgrade('models.md');
    assert.ok(expect(run([], hook)).includes(`模拟硬链接失败：${code}`));
    assert.ok(read(model).endsWith('新版教材'));
    expect(run(['--check']));
  });

  test(`不支持硬链接 ${code}：卸载时刚保存的文件要放回原处`, t => {
    const { run, model, root } = lab(t);
    expect(run());
    const out = expect(run(['--uninstall'], `${hook}
      once('renameSync', (_, p) => p === model, move => { fs.writeFileSync(model, note); move(); });`), 1);
    assert.ok(out.includes(`模拟硬链接失败：${code}`));
    assert.equal(read(model), note);
    expect(run(['--uninstall'], hook));
    assert.deepEqual(readdirSync(root), ['models.md']);
    assert.equal(read(model), note);
  });
}

test('硬链接报 EEXIST 不能改用复制，更新失败且原件在原处', t => {
  const { run, model, upgrade } = lab(t);
  expect(run());
  const old = read(model);
  upgrade('models.md');
  const result = run([], `once('linkSync', (_, src, dest) => dest === model, () => {
    throw Object.assign(new Error('已存在'), { code: 'EEXIST' });
  })`);
  assert.match(expect(result, 1), /发生变化/);
  assert.equal(read(model), old);
});

test('不支持硬链接：复制半截失败，只清自己的残片，原件放回后能重装', t => {
  const { run, root, upgrade } = lab(t);
  expect(run());
  const before = snapshot(root);
  upgrade('models.md');
  const result = run([], `${noLinks('ENOTSUP')}
    once('writeFileSync', (_, fd) => typeof fd === 'number', ${diskFull});`);
  assert.match(expect(result, 1), /模拟磁盘满/);
  assert.deepEqual(snapshot(root), before);
  retry(t, run);
});

test('不支持硬链接：复制失败前文件已被用户替换，两份内容都保留', t => {
  const { run, model, upgrade } = lab(t);
  expect(run());
  const old = read(model);
  upgrade('models.md');
  const result = run([], `${noLinks('EXDEV')}
    once('writeFileSync', (_, fd) => typeof fd === 'number', (_, fd, data) => {
      fs.writeSync(fd, data.subarray(0, 8));
      fs.renameSync(model, join(home, '旧残片'));
      fs.writeFileSync(model, note, { flag: 'wx' });
      throw new Error('模拟复制失败');
    });`);
  const held = expect(result, 1).match(/保留的原件：([^\r\n]+)/)?.[1];
  assert.ok(held, result.output);
  assert.equal(read(held), old);
  assert.equal(read(model), note);
});

test('不支持硬链接：放回时复制结果和原件不一致，保留原件并指出位置', t => {
  const { run, model } = lab(t);
  expect(run());
  const result = run(['--uninstall'], `${noLinks('EPERM')}
    once('renameSync', (_, p) => p === model, move => { fs.writeFileSync(model, note); move(); });
    once('writeFileSync', (_, fd) => typeof fd === 'number', (_, fd) => fs.writeSync(fd, '另一份内容'));`);
  const held = expect(result, 1).match(/保留的原件：([^\r\n]+)/)?.[1];
  assert.ok(held, result.output);
  assert.equal(read(held), note);
  assert.equal(read(model), '另一份内容');
});

test('检查个人改动仍返回 1，说明有意修改可以忽略，缺件不这样提示', t => {
  const { run, model, upgrade } = lab(t);
  expect(run());
  writeFileSync(model, note);
  upgrade('models.md');
  expect(run());
  assert.match(expect(run(['--check']), 1), /已修改：models\.md.*自己.*忽略/);
  unlinkSync(model);
  assert.doesNotMatch(expect(run(['--check']), 1), /忽略/);
});

test('首次安装：第三份教材只写了一部分，空出空间后应能重装', t => {
  const { run, root, manifest } = lab(t);
  const out = expect(run([], `once('writeFileSync', n => n === 3, ${diskFull})`), 1);
  assert.match(out, /模拟磁盘满/);
  assert.doesNotMatch(out, /已安装或更新/);
  t.diagnostic(`已留下 ${existsSync(root) ? readdirSync(root).length : 0} 项，清单存在：${existsSync(manifest)}`);
  retry(t, run);
});

test('首次安装：入口刚写完就强制结束，重装后应能检查通过', t => {
  const { root, run, manifest } = lab(t);
  const stopped = run([], `once('writeFileSync', (_, p) => basename(p) === 'SKILL.md' && !p.includes('role-skills'), write => {
    write(); process.kill(process.pid, 'SIGKILL');
  })`);
  assert.notEqual(stopped.status, 0);
  assert.doesNotMatch(stopped.output, /已安装或更新/);
  t.diagnostic(`入口存在：${existsSync(join(root, 'SKILL.md'))}，清单存在：${existsSync(manifest)}`);
  retry(t, run);
});

test('更新：第二份教材被占用，解除占用后重装应能核对全部文件', t => {
  const { run, model, role, upgrade } = lab(t);
  expect(run());
  upgrade('models.md', 'roles.md');
  const first = run([], `once('renameSync', n => n === 2, () => {
    throw Object.assign(new Error('模拟占用'), { code: 'EBUSY' });
  })`);
  assert.match(expect(first, 1), /占用/);
  assert.doesNotMatch(first.output, /已安装或更新/);
  t.diagnostic(`失败时 models 已更新：${read(model).endsWith('新版教材')}，roles 已更新：${read(role).endsWith('新版教材')}`);
  retry(t, run);
});

test('更新：临时文件写到一半磁盘满，应保住原件并清掉残片', t => {
  const { run, model, root, upgrade } = lab(t);
  expect(run());
  const before = read(model);
  upgrade('models.md');
  assert.match(expect(run([], `once('writeFileSync', (_, p) => p.endsWith('.tmp'), ${diskFull})`), 1), /模拟磁盘满/);
  assert.equal(read(model), before);
  retry(t, run);
  assert.deepEqual(readdirSync(root).filter(f => f.endsWith('.tmp')), []);
});

test('更新：核对后用户在保存，新内容不能被临时文件覆盖', t => {
  const { run, model, upgrade } = lab(t);
  expect(run());
  upgrade('models.md');
  const result = run([], `once('writeFileSync', (_, p) => p.endsWith('.tmp'), write => {
    write(); fs.writeFileSync(model, note);
  })`);
  assert.ok(existsSync(model) && read(model) === note, '用户刚保存的笔记丢失。\n' + result.output);
  assert.notEqual(result.status, 0);
});

test('卸载：读完待删文件后用户立即保存，新内容应保留', t => {
  const { run, model } = lab(t);
  expect(run());
  // 无论是直接删，还是先移走原件，都在第一次真正动它之前保存用户内容。
  const result = run(['--uninstall'], `let saved = false;
    for (const method of ['unlinkSync', 'renameSync']) {
      once(method, (_, p) => !saved && p === model, change => {
        saved = true; fs.writeFileSync(model, note); return change();
      });
    }`);
  assert.ok(existsSync(model) && read(model) === note, '用户刚保存的笔记丢失。\n' + result.output);
  assert.notEqual(result.status, 0, result.output);
});

test('更新：第二份教材在复查之前被用户改动，应保留它并停止', t => {
  const { run, role, upgrade } = lab(t);
  expect(run());
  upgrade('models.md', 'roles.md');
  const result = run([], `once('renameSync', n => n === 1, rename => {
    rename(); fs.writeFileSync(join(root, 'roles.md'), note);
  })`);
  assert.equal(read(role), note);
  assert.match(expect(result, 1), /发生变化/);
});

test('更新：原件移走前后用户各保存一次，两份内容都保留并指出保留位置', t => {
  const { run, model, upgrade } = lab(t);
  expect(run());
  upgrade('models.md');
  const result = run([], `once('renameSync', (_, p) => p === model, rename => {
    fs.writeFileSync(model, note);
    rename();
    fs.writeFileSync(model, '第二次保存', { flag: 'wx' });
  })`);
  const held = expect(result, 1).match(/保留的原件：([^\r\n]+)/)?.[1];
  assert.ok(held, result.output);
  assert.equal(read(held), note);
  assert.equal(read(model), '第二次保存');
});

test('更新：放入新版前同一位置出现新文件，不覆盖，旧文件另存', t => {
  const { run, model, upgrade } = lab(t);
  expect(run());
  const old = read(model);
  upgrade('models.md');
  const result = run([], `once('linkSync', (_, src, dest) => dest === model, link => {
    fs.writeFileSync(model, note, { flag: 'wx' });
    return link();
  })`);
  const held = expect(result, 1).match(/保留的原件：([^\r\n]+)/)?.[1];
  assert.ok(held, result.output);
  assert.equal(read(held), old);
  assert.equal(read(model), note);
});

test('并发：来源不明的占位不抢，预览和检查不需要占位', t => {
  const { run, dir, root } = lab(t);
  expect(run());
  const lock = join(dir, '.build-team.botschool.lock');
  mkdirSync(lock);
  const before = snapshot(root);
  for (const flags of [[], ['--uninstall']]) {
    const out = expect(run(flags), 1);
    assert.match(out, /另一个安装正在进行.*稍后再试.*手动/);
    assert.ok(out.includes(lock));
  }
  expect(run(['--dry-run']));
  expect(run(['--check']));
  assert.deepEqual(readdirSync(lock), []);
  assert.deepEqual(snapshot(root), before);
});

test('首次安装：目标文件在创建前已被用户保存，应拒绝覆盖', t => {
  const { run, model } = lab(t);
  const result = run([], `once('writeFileSync', (_, p) => basename(p) === 'models.md', write => {
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(model, note, { flag: 'wx' }); return write();
  })`);
  assert.equal(read(model), note);
  expect(result, 1);
});

function requireExclusive(result) {
  expect(result);
  assert.match(result.output, /第二个进程退出码：1\n[\s\S]*另一个安装正在进行[，, ]*稍后再试/, result.output);
}

test('并发：两个进程同时首次安装，最终应有一套完整教材', t => {
  const { run } = lab(t);
  // 在开始读取教材时插入第二个进程，既适用于直接写入，也适用于先在旁边备齐。
  const result = run([], `once('readFileSync', (_, p) => p === join(home, '教材', 'build-team', 'models.md'),
    read => { other(); return read(); })`);
  expect(run(['--check']));
  requireExclusive(result);
});

test('并发：两个进程更新同一版，先后退出后重装应能恢复', t => {
  const { run, upgrade } = lab(t);
  expect(run());
  upgrade('models.md', 'roles.md');
  const result = run([], `once('renameSync', n => n === 1, rename => { rename(); other(); })`);
  assert.match(result.output, /第二个进程退出码：\d/);
  t.diagnostic(result.output.trim());
  const check = run(['--check']);
  retry(t, run);
  expect(check);
  requireExclusive(result);
});

test('并发：补缺件时另一进程卸载，不能只剩一个文件却提示已安装', t => {
  const { run, root, model } = lab(t);
  expect(run());
  unlinkSync(model);
  const result = run([], `once('mkdirSync', (_, p) => p === root, mkdir => { other('--uninstall'); return mkdir(); })`);
  assert.match(result.output, /第二个进程退出码：\d/);
  const check = run(['--check']);
  t.diagnostic(`最终目录：${existsSync(root) ? readdirSync(root).join('、') : '不存在'}`);
  assert.ok(result.status !== 0 || check.status === 0, result.output + check.output);
  if (check.status !== 0) assert.doesNotMatch(result.output, /已安装或更新/);
  expect(check);
  requireExclusive(result);
});

function record({ checksum, ...fields }, extra = {}) {
  const data = { ...fields, ...extra };
  return JSON.stringify({ ...data, checksum: hash(JSON.stringify(data)) }, null, 2) + '\n';
}

test('清单：截断、清空、删空文件列表、校验值不符、未来格式均应停止且不写', t => {
  const { root, manifest, run } = lab(t);
  expect(run());
  const original = read(manifest);
  const data = JSON.parse(original);
  writeFileSync(join(root, '用户笔记.md'), note);
  for (const [reason, raw] of [
    ['截断', original.slice(0, -7)], ['清空', ''], ['文件列表空', record(data, { files: {} })],
    ['校验值不符', original.replace(data.checksum, '0'.repeat(64))],
    ['新格式', record(data, { version: data.version + 1 })],
    ['多了未知字段', record(data, { unknownField: '未来的数据' })],
  ]) {
    writeFileSync(manifest, raw);
    const before = snapshot(root);
    for (const flags of [[], ['--check'], ['--uninstall']]) {
      assert.match(expect(run(flags), 1), /安装清单/, reason);
      assert.deepEqual(snapshot(root), before, reason);
    }
  }
});

test('清单：格式相同的新版已装好，必须确认后才能降级', t => {
  const { run, source, root, model, upgrade } = lab(t);
  const pkg = join(source, 'package.json');
  const material = join(source, 'build-team/models.md');
  const original = read(material);
  const originalPkg = read(pkg);
  writeFileSync(pkg, JSON.stringify({ ...JSON.parse(originalPkg), version: '2.0.0' }));
  upgrade('models.md');
  expect(run());
  assert.ok(read(model).endsWith('新版教材'));
  writeFileSync(pkg, originalPkg);
  writeFileSync(material, original);
  const before = snapshot(root);
  const old = run();
  t.diagnostic(`已换成旧内容：${read(model) === original}，退出码 ${old.status}`);
  assert.match(expect(old, 1), /降级/);
  assert.deepEqual(snapshot(root), before);
  const flag = old.output.match(/--[a-z-]*downgrade\b/)?.[0];
  assert.ok(flag, '没有告诉用户如何确认降级');
  expect(run([flag]));
  assert.equal(read(model), original);
  expect(run(['--check']));
});

test('清单：在不区分大小写的盘上，同一文件两个拼法不能删掉现用教材', t => {
  const { run, model, root, manifest } = lab(t);
  expect(run());
  if (!existsSync(join(root, 'MODELS.md'))) copyFileSync(model, join(root, 'MODELS.md'));
  const data = JSON.parse(read(manifest));
  data.files['MODELS.md'] = data.files['models.md'];
  writeFileSync(manifest, record(data));
  const before = snapshot(root);
  const result = run();
  const check = run(['--check']);
  t.diagnostic(`更新退出码 ${result.status}，检查退出码 ${check.status}`);
  assert.ok(existsSync(model), result.output + check.output);
  expect(result, 1);
  expect(check, 1);
  assert.deepEqual(snapshot(root), before);
  expect(run(['--uninstall']), 1);
  assert.deepEqual(snapshot(root), before);
});

test('清单：更新进行中记录被人改掉，应停下并保留新记录', t => {
  const { run, manifest, upgrade } = lab(t);
  expect(run());
  upgrade('models.md');
  const result = run([], `once('renameSync', n => n === 1, rename => {
    rename(); fs.writeFileSync(join(root, '.botschool-install.json'), note);
  })`);
  assert.equal(read(manifest), note);
  assert.match(expect(result, 1), /发生变化/);
});

test('边界：只读的个人修改，在更新及卸载后仍然保留', t => {
  const { run, role, upgrade } = lab(t);
  expect(run());
  upgrade('models.md', 'roles.md');
  writeFileSync(role, note);
  chmodSync(role, 0o444);
  try {
    for (const flags of [[], ['--uninstall']]) {
      assert.match(expect(run(flags)), /保留已修改：roles.md/);
      assert.equal(read(role), note);
    }
  } finally { if (existsSync(role)) chmodSync(role, 0o600); }
});

test('边界：只读的原版教材让更新失败时，应保留原件且能在解除只读后重装', t => {
  const { run, role, root, upgrade } = lab(t);
  expect(run());
  const old = read(role);
  upgrade('roles.md');
  chmodSync(role, 0o444);
  try {
    const result = run();
    t.diagnostic(`只读时退出码 ${result.status}，原件保留：${read(role) === old}`);
    if (result.status !== 0) {
      assert.equal(read(role), old);
      assert.doesNotMatch(result.output, /已安装或更新/);
      assert.deepEqual(readdirSync(root).filter(f => f.endsWith('.tmp')), []);
    } else expect(run(['--check']));
  } finally { if (existsSync(role)) chmodSync(role, 0o600); }
  retry(t, run);
});

test('边界：已有 Build-Team 用户文件夹，不应因大小写不同被接管', t => {
  const { run, dir, root } = lab(t);
  const original = join(dir, 'Build-Team');
  mkdirSync(original, { recursive: true });
  writeFileSync(join(original, 'SKILL.md'), note);
  const same = existsSync(root);
  const before = snapshot(original);
  for (const flags of [[], ['--uninstall']]) {
    expect(run(flags), same ? 1 : 0);
    assert.deepEqual(snapshot(original), before);
  }
});

test('边界：超过 400 个字符的目标路径，安装、检查、卸载均不丢旁边的笔记', t => {
  const { run, home } = lab(t);
  const long = join(home, ...Array(7).fill('a'.repeat(60)));
  mkdirSync(long, { recursive: true });
  const mine = join(long, '笔记.md');
  writeFileSync(mine, note);
  for (const flags of [[], ['--check'], ['--uninstall']]) {
    expect(run(flags, '', ['--dir', long]));
    assert.equal(read(mine), note);
  }
  t.diagnostic(`目标文件夹长度 ${long.length}`);
  assert.deepEqual(readdirSync(long), ['笔记.md']);
});

test('边界：家目录本身是链接时，默认平台和指定家目录都应停止', t => {
  const { run, home, env } = lab(t);
  const real = join(home, '实际目录');
  const alias = join(home, '家目录联接');
  mkdirSync(real);
  writeFileSync(join(real, '笔记.md'), note);
  symlinkSync(real, alias, linkType);
  env.USERPROFILE = env.HOME = alias;
  const before = snapshot(real);
  for (const target of [['codex'], ['--dir', '~']]) {
    assert.match(expect(run([], '', target), 1), /普通目录/);
    assert.deepEqual(snapshot(real), before);
  }
});

test('边界：更新途中子目录换成联接，再次查目录时应停下', t => {
  const { run, home, upgrade, root } = lab(t);
  expect(run());
  const other = join(home, '同事的资料');
  mkdirSync(other);
  writeFileSync(join(other, '笔记.md'), note);
  const before = snapshot(other);
  const skills = snapshot(join(root, 'role-skills'));
  upgrade('models.md', 'role-skills/risk-review/SKILL.md');
  const result = run([], `once('renameSync', n => n === 1, rename => {
    rename(); const folder = join(root, 'role-skills');
    fs.renameSync(folder, join(home, '原先的技能'));
    fs.symlinkSync(join(home, '同事的资料'), folder, '${linkType}');
  })`);
  assert.match(expect(result, 1), /普通目录/);
  assert.deepEqual(snapshot(other), before);
  assert.deepEqual(snapshot(join(home, '原先的技能')), skills);
});

test('边界：清理空目录前刚放进笔记，应保留笔记和所在目录', t => {
  const { run, root } = lab(t);
  expect(run());
  const result = run(['--uninstall'], `once('rmdirSync', (_, p) => p === root, remove => {
    fs.writeFileSync(join(root, '笔记.md'), note, { flag: 'wx' }); return remove();
  })`);
  assert.match(expect(result), /保留内容/);
  assert.equal(read(join(root, '笔记.md')), note);
});

test('指定目录：假家本身，只处理其 build-team，旁边的用户文件保留', t => {
  const { home, run } = lab(t);
  const mine = join(home, 'SKILL.md');
  writeFileSync(mine, note);
  for (const flags of [[], ['--check'], ['--uninstall']]) {
    expect(run(flags, '', ['--dir', home]));
    assert.equal(read(mine), note);
  }
  assert.ok(!existsSync(join(home, 'build-team')));
});

test('指定目录：把教材仓库副本本身当目标，不应改教材', t => {
  const { source, run } = lab(t);
  const before = snapshot(source);
  for (const flags of [[], ['--check'], ['--uninstall']]) {
    assert.match(expect(run(flags, '', ['--dir', source]), 1), /同名目录/);
    assert.deepEqual(snapshot(source), before);
  }
});

test('指定目录：盘根只预览，模拟没有同名文件夹，必须拒绝', {
  skip: !process.allowedNodeEnvironmentFlags.has('--permission') && '需要 Node 的只读模式',
}, t => {
  const { home, run } = lab(t);
  const drive = parse(resolve(home)).root;
  // 只走预览，Node 再禁止所有写入；不读取盘根真实的 build-team 内容。
  const result = run(['--dry-run'], `
    const base = ${JSON.stringify(drive)};
    const empty = join(base, 'build-team');
    const stat = fs.lstatSync;
    fs.lstatSync = (p, ...args) => {
      if (p === base) {
        fs.writeSync(2, '命中测试点：lstatSync\\n');
        return stat(home, ...args);
      }
      if (p.startsWith(empty)) return undefined;
      return stat(p, ...args);
    };
    syncBuiltinESMExports();`,
    ['--dir', drive], ['--permission', '--allow-fs-read=*']);
  t.diagnostic(`退出码 ${result.status}，${result.output.split('\n').filter(s => /技能目录|预览结束/.test(s)).join('；')}`);
  assert.match(expect(result, 1), /根目录|盘根/);
  assert.doesNotMatch(result.output, /将写入|预览结束/);
});

test('补充：第二个待卸载文件在复查前变成文件链接，应停止并保留笔记', t => {
  const { home, run, role } = lab(t);
  expect(run());
  const mine = join(home, '用户笔记.md');
  const original = read(role);
  writeFileSync(mine, note);
  try {
    symlinkSync(mine, join(home, '临时文件链接'), 'file');
  } catch (error) {
    if (error.code === 'EPERM') return t.skip('本机没有创建文件符号链接的权限');
    throw error;
  }
  // 原件现会先移到独占的保留目录；仍在第一份教材真正删除后替换第二份。
  const result = run(['--uninstall'], `once('unlinkSync', (_, p) => basename(p) === 'models.md', remove => {
    remove(); const path = join(root, 'roles.md');
    fs.renameSync(path, join(home, '原件.md'));
    fs.renameSync(join(home, '临时文件链接'), path);
  })`);
  assert.match(expect(result, 1), /链接/);
  assert.equal(read(mine), note);
  assert.equal(read(join(home, '原件.md')), original);
});

test('补充：卸载第三份时被占用，重试能完成并保留用户修改和额外文件', t => {
  const { root, run } = lab(t);
  expect(run());
  const mine = join(root, '笔记.md');
  const entry = join(root, 'SKILL.md');
  writeFileSync(mine, note);
  writeFileSync(entry, '个人入口');
  const result = run(['--uninstall'], `once('unlinkSync', n => n === 3, () => {
    throw Object.assign(new Error('占用'), { code: 'EBUSY' });
  })`);
  assert.match(expect(result, 1), /占用/);
  assert.doesNotMatch(result.output, /已卸载/);
  assert.equal(read(entry), '个人入口');
  assert.equal(read(mine), note);
  expect(run(['--uninstall']));
  assert.deepEqual(readdirSync(root).sort(), ['SKILL.md', '笔记.md']);
  assert.equal(read(entry), '个人入口');
  assert.equal(read(mine), note);
});

test('补充：已有用户硬链接备份，更新和卸载均不改变备份内容', t => {
  const { home, run, model, upgrade } = lab(t);
  expect(run());
  const old = read(model);
  const backup = join(home, '我的备份.md');
  linkSync(model, backup);
  upgrade('models.md');
  expect(run());
  assert.equal(read(backup), old);
  assert.ok(read(model).endsWith('新版教材'));
  expect(run(['--uninstall']));
  assert.equal(read(backup), old);
});

test('补充：更新时另一份教材被保存，不能在检查不通过时告诉用户已经装好', t => {
  const { run, role, upgrade } = lab(t);
  expect(run());
  upgrade('models.md');
  const result = run([], `once('renameSync', n => n === 1, rename => {
    rename(); fs.writeFileSync(join(root, 'roles.md'), note);
  })`);
  assert.equal(read(role), note);
  const check = run(['--check']);
  assert.match(expect(check, 1), /已修改：roles.md/);
  assert.doesNotMatch(result.output, /已安装或更新|已是当前版本/, result.output + check.output);
  assert.match(expect(result, 1), /roles\.md/);
});

test('补充：家目录是联接，显式指定它下方的技能文件夹时也应提示', t => {
  const { home, env, run } = lab(t);
  const real = join(home, '家目录原件');
  const alias = join(home, '家目录联接');
  mkdirSync(join(real, 'skills'), { recursive: true });
  symlinkSync(real, alias, linkType);
  env.HOME = env.USERPROFILE = alias;
  const before = snapshot(real);
  const preview = run(['--dry-run'], '', ['--dir', join(alias, 'skills')]);
  assert.deepEqual(snapshot(real), before);
  const install = run([], '', ['--dir', join(alias, 'skills')]);
  t.diagnostic(`退出码 ${preview.status}，${preview.output.split('\n').find(s => s.includes('预览结束'))}`);
  for (const result of [preview, install]) {
    assert.match(expect(result), /提醒|警告|真实位置|实际位置/);
    assert.ok(result.output.includes(join(real, 'skills')), '没有指出真实位置');
  }
  assert.ok(existsSync(join(real, 'skills/build-team/SKILL.md')));
});
