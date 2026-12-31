// node --test scripts/install.safety.test.mjs。只在临时假家里运行安装器副本。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync, chmodSync, copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync,
  readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import { basename, dirname, join, parse, resolve } from 'node:path';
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
      import { basename, dirname, join } from 'node:path';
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
      // 写入可能用路径，也可能用独占创建时拿到的文件句柄。按实际目标选测试点。
      const paths = new Map();
      const open = fs.openSync;
      fs.openSync = (path, ...args) => {
        const fd = open(path, ...args);
        if (args[0] === 'wx') paths.set(fd, path);
        else paths.delete(fd);
        return fd;
      };
      const target = p => paths.get(p) ?? p;
      const copyingModel = (_, fd) => typeof fd === 'number' && target(fd) === model;
      syncBuiltinESMExports();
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

// 恢复时不能复制：原路径空着，提示中的完整路径必须能读到原件。
function onlyBackup(out, model, text) {
  assert.ok(!existsSync(model), out);
  assert.doesNotMatch(out, /已把副本放回原处/);
  const held = out.match(/保留的原件：([^\r\n]+)/)?.[1];
  assert.ok(held && workDirs(dirname(model)).includes(dirname(held)) && basename(held) === basename(model), out);
  assert.equal(read(held), text);
  return held;
}

function withBackup(before, held) {
  const { 'models.md': original, ...rest } = before;
  return { ...rest, [basename(dirname(held))]: { 'models.md': original } };
}

for (const code of ['ENOTSUP', 'EOPNOTSUPP', 'EPERM', 'EXDEV', 'ENOSYS']) {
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

  test(`不支持硬链接 ${code}：卸载时刚保存的原件只留在备份里，再卸载也不删`, t => {
    const { run, model, root } = lab(t);
    expect(run());
    const out = expect(run(['--uninstall'], `${hook}
      once('renameSync', (_, p) => p === model, move => { fs.writeFileSync(model, note); move(); });`), 1);
    assert.ok(out.includes(`模拟硬链接失败：${code}`));
    const held = onlyBackup(out, model, note);
    assert.ok(expect(run(['--uninstall'], hook)).includes(dirname(held)));
    assert.deepEqual(snapshot(root), { [basename(dirname(held))]: { 'models.md': hash(note) } });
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

const brokenCopy = `${noLinks('ENOTSUP')}
  once('writeFileSync', copyingModel, ${diskFull});`;

test('不支持硬链接：复制半截失败，只清自己的残片，保留原件后能重装', t => {
  const { run, root, model, upgrade } = lab(t);
  expect(run());
  const before = snapshot(root);
  const old = read(model);
  upgrade('models.md');
  const result = run([], brokenCopy);
  assert.match(expect(result, 1), /模拟磁盘满/);
  const held = onlyBackup(result.output, model, old);
  assert.deepEqual(snapshot(root), withBackup(before, held));
  retry(t, run);
  assert.equal(read(held), old);
});

function workDirs(root) {
  return readdirSync(root, { withFileTypes: true })
    .filter(e => e.isDirectory() && e.name.startsWith('.botschool-')).map(e => join(root, e.name));
}

for (const code of ['ENOTEMPTY', 'EPERM', 'EBUSY']) {
  for (const persistent of [false, true]) {
    test(`清理残片：删目录遇到 ${code}，${persistent ? '一直失败' : '只失败一次'}`, t => {
      const { run, root, model, upgrade } = lab(t);
      expect(run());
      const old = read(model);
      const before = snapshot(root);
      upgrade('models.md');
      const out = expect(run([], `${brokenCopy}
        let work, attempts = 0, closed = false;
        once('closeSync', copyingModel, close => { close(); closed = true; });
        const remove = fs.rmdirSync;
        fs.rmdirSync = path => {
          if (!work && basename(path).startsWith('.botschool-')) work = path;
          if (path === work) {
            fs.writeSync(2, '删目录：' + (++attempts) + '，复制文件已关闭：' + closed + '\\n');
            if (${persistent} || attempts === 1) throw Object.assign(new Error('模拟清理失败'), { code: '${code}', path });
          }
          return remove(path);
        };
        syncBuiltinESMExports();`), 1);
      assert.match(out, /BotSchool：模拟磁盘满/);
      assert.match(out, /删目录：1，复制文件已关闭：true/);
      assert.match(out, /删目录：2，/);
      const held = onlyBackup(out, model, old);
      if (!persistent) {
        assert.doesNotMatch(out, /没能清理|模拟清理失败/);
        assert.deepEqual(snapshot(root), withBackup(before, held));
        return;
      }
      const dirs = workDirs(root).filter(p => p !== dirname(held));
      assert.equal(dirs.length, 1);
      const [left] = dirs;
      assert.deepEqual(readdirSync(left), []);
      assert.deepEqual(snapshot(root), { ...withBackup(before, held), [basename(left)]: {} });
      assert.ok(out.indexOf(left) > out.indexOf('模拟磁盘满'), out);
      assert.match(out, /请.*核对.*移走/);
    });
  }
}

test('清理残片：重试期间刚放进的笔记和刚保存的目标都要保留', t => {
  const { run, root, model, upgrade } = lab(t);
  expect(run());
  const old = read(model);
  upgrade('models.md');
  const out = expect(run([], `${brokenCopy}
    once('rmdirSync', (_, p) => basename(p).startsWith('.botschool-'), (_, p) => {
      fs.writeFileSync(join(p, '笔记.md'), note, { flag: 'wx' });
      fs.writeFileSync(model, note, { flag: 'wx' });
      throw Object.assign(new Error('暂时被占用'), { code: 'EBUSY' });
    });`), 1);
  assert.match(out, /BotSchool：模拟磁盘满[\s\S]*保留的原件/);
  assert.equal(read(model), note);
  assert.equal(read(out.match(/保留的原件：([^\r\n]+)/)[1]), old);
  const work = workDirs(root).find(p => existsSync(join(p, '笔记.md')));
  assert.ok(work && out.includes(work), out);
  assert.equal(read(join(work, '笔记.md')), note);
});

test('清理残片：首装失败，只清本次写的内容，保留新笔记和改过的教材', t => {
  const { run, dir } = lab(t);
  const out = expect(run([], `once('writeFileSync', n => n === 3, (write, fd, data, options) => {
    const stage = dirname(target(fd));
    fs.writeFileSync(join(stage, '笔记.md'), note);
    fs.writeFileSync(join(stage, 'models.md'), note);
    const role = join(stage, 'roles.md');
    fs.renameSync(role, join(home, '原先的教材'));
    fs.copyFileSync(join(home, '原先的教材'), role);
    (${diskFull})(write, fd, data, options);
  });`), 1);
  assert.match(out, /BotSchool：模拟磁盘满/);
  const stages = readdirSync(dir).filter(name => name.endsWith('.tmp'));
  assert.equal(stages.length, 1);
  const stage = join(dir, stages[0]);
  assert.ok(out.includes(stage), out);
  assert.deepEqual(snapshot(stage), {
    '笔记.md': hash(note), 'models.md': hash(note), 'roles.md': hash(readFileSync(join(repo, 'build-team/roles.md'))),
  });
});

test('清理残片：半截文件删不掉，仍要单独保留原件，所有清理合计最多等 750 毫秒', t => {
  const { run, root, model, upgrade } = lab(t);
  expect(run());
  const old = read(model);
  upgrade('models.md');
  const out = expect(run([], `${brokenCopy}
    let waited = 0;
    Atomics.wait = (_view, _index, _value, ms) => { waited += ms; };
    process.on('exit', () => fs.writeSync(2, '总共等了：' + waited + '\\n'));
    const unlink = fs.unlinkSync;
    fs.unlinkSync = path => {
      if (fs.statSync(path).size === 8) throw Object.assign(new Error('半截文件被占用'), { code: 'EBUSY' });
      return unlink(path);
    };
    fs.rmdirSync = () => { throw Object.assign(new Error('目录被占用'), { code: 'EBUSY' }); };
    syncBuiltinESMExports();`), 1);
  assert.match(out, /BotSchool：模拟磁盘满/);
  const waited = Number(out.match(/总共等了：(\d+)/)?.[1]);
  assert.ok(waited > 0 && waited <= 750, out);
  const held = onlyBackup(out, model, old);
  const part = workDirs(root).map(p => join(p, 'models.md')).find(p => p !== held && existsSync(p));
  assert.ok(part && out.includes(part), out);
  assert.deepEqual(readFileSync(part), Buffer.from(old).subarray(0, 8));
});

test('清理残片：移走原件前，临时目录里有人保存了同名文件', t => {
  const { run, root, model, upgrade } = lab(t);
  expect(run());
  const old = read(model);
  upgrade('models.md');
  const out = expect(run([], `once('mkdirSync', (_, p) => basename(p).startsWith('.botschool-'), (mkdir, p) => {
    mkdir(); fs.writeFileSync(join(p, 'models.md'), note, { flag: 'wx' });
  });`), 1);
  assert.equal(read(model), old);
  const [work] = workDirs(root);
  assert.ok(work && out.includes(work), out);
  assert.equal(read(join(work, 'models.md')), note);
});

test('清理残片：临时文件删除失败后有人改写，重试不能删除新内容', t => {
  const { run, root, model, upgrade } = lab(t);
  expect(run());
  const old = read(model);
  upgrade('models.md');
  const out = expect(run([], `${brokenCopy}
    once('unlinkSync', (_, p) => basename(p) === '.new.tmp', (_, p) => {
      fs.writeFileSync(p, note);
      throw Object.assign(new Error('文件被占用'), { code: 'EPERM' });
    });`), 1);
  assert.match(out, /BotSchool：模拟磁盘满/);
  const held = onlyBackup(out, model, old);
  assert.deepEqual(workDirs(root), [dirname(held)]);
  assert.equal(read(join(dirname(held), '.new.tmp')), note);
});

test('清理残片：更新时别人先建了同名临时文件，不能删', t => {
  const { run, root, model, upgrade } = lab(t);
  expect(run());
  const old = read(model);
  upgrade('models.md');
  const out = expect(run([], `once('mkdirSync', (_, p) => basename(p).startsWith('.botschool-'), (mkdir, p) => {
    mkdir(); fs.writeFileSync(join(p, '.new.tmp'), note, { flag: 'wx' });
  });`), 1);
  assert.equal(read(model), old);
  const [work] = workDirs(root);
  assert.ok(work && out.includes(work), out);
  assert.equal(read(join(work, '.new.tmp')), note);
});

test('清理残片：写入、关闭和释放占位都出错，先报写入失败', t => {
  const { run, dir, model, upgrade } = lab(t);
  expect(run());
  const old = read(model);
  upgrade('models.md');
  const lock = join(dir, '.build-team.botschool.lock');
  const out = expect(run([], `${brokenCopy}
    once('closeSync', copyingModel, close => { close(); throw new Error('模拟关闭失败'); });
    once('rmdirSync', (_, p) => p === join(dir, '.build-team.botschool.lock'), () => { throw new Error('模拟释放失败'); });`), 1);
  assert.match(out, /命中测试点：closeSync/);
  assert.match(out, /BotSchool：模拟磁盘满[\s\S]*BotSchool：关闭文件时也出了错[\s\S]*BotSchool：没能清理占位文件夹/);
  assert.ok(out.includes(`请核对：${model}`) && out.includes(lock), out);
  assert.deepEqual(readdirSync(lock), []);
  onlyBackup(out, model, old);
});

for (const partial of [true, false]) {
  test(`清理残片：${partial ? '写入失败' : '关闭失败'}时用户刚把内容缩短，不能当成残片删除`, t => {
    const { run, model, upgrade } = lab(t);
    expect(run());
    const old = read(model);
    upgrade('models.md');
    const out = expect(run([], `${partial ? brokenCopy : noLinks('ENOTSUP')}
      once('closeSync', copyingModel, close => {
        close(); fs.truncateSync(model, 4);
        if (!${partial}) throw new Error('模拟关闭失败');
      });`), 1);
    assert.match(out, partial ? /BotSchool：模拟磁盘满/ : /BotSchool：模拟关闭失败/);
    const saved = readFileSync(model);
    assert.equal(saved.length, 4, out);
    assert.deepEqual(saved, Buffer.from(old).subarray(0, 4));
    const held = out.match(/保留的原件：([^\r\n]+)/)?.[1];
    assert.ok(held, out);
    assert.equal(read(held), old);
  });
}

test('清理残片：首装失败，读完待删文件时用户刚保存笔记', t => {
  const { run, dir } = lab(t);
  const out = expect(run([], `once('writeFileSync', n => n === 3, ${diskFull});
    const stagedModel = (_, p) => typeof p === 'string' && basename(p) === 'models.md' && dirname(p).endsWith('.tmp');
    once('readFileSync', stagedModel, (read, p) => {
      const bytes = read(); fs.writeFileSync(p, note); return bytes;
    });
    // 有些 Node 版本加载模块时会用 URL 读文件。这里主动读一次，让其他版本也能测到。
    fs.readFileSync(new URL(import.meta.url));`), 1);
  assert.match(out, /命中测试点：writeFileSync/);
  assert.match(out, /命中测试点：readFileSync/);
  assert.match(out, /BotSchool：模拟磁盘满/);
  const stages = readdirSync(dir).filter(name => name.endsWith('.tmp'));
  assert.equal(stages.length, 1, out);
  const path = join(dir, stages[0], 'models.md');
  assert.equal(read(path), note);
  assert.ok(out.includes(path), out);
});

test('清理残片：首装重试时临时目录已移走，不能跟着目录链接继续删', t => {
  const { run, home } = lab(t);
  const out = expect(run([], `once('writeFileSync', (_, fd) => basename(target(fd)) === 'SKILL.md', ${diskFull});
    once('unlinkSync', (_, p) => basename(p) === 'models.md', (_, p) => {
      const stage = dirname(p), saved = join(home, '另存的教材');
      fs.renameSync(stage, saved);
      fs.symlinkSync(saved, stage, '${linkType}');
      throw Object.assign(new Error('目录被占用'), { code: 'EBUSY' });
    });`), 1);
  assert.match(out, /命中测试点：unlinkSync/);
  assert.match(out, /BotSchool：模拟磁盘满[\s\S]*没能清理/);
  const saved = join(home, '另存的教材');
  assert.ok(existsSync(join(saved, 'models.md')), out);
  assert.equal(read(join(saved, 'models.md')), read(join(repo, 'build-team/models.md')));
  assert.deepEqual(readdirSync(join(saved, 'role-skills/interface-check')), []);
});

test('清理残片：计划更新后用户另存了内容相同的新文件，不能替换', t => {
  const { run, model, upgrade } = lab(t);
  expect(run());
  const old = read(model);
  upgrade('models.md');
  const result = run([], `once('writeFileSync', (_, fd) => basename(target(fd)) === '.new.tmp', write => {
    write();
    const saved = join(home, '先前的文件');
    fs.renameSync(model, saved); fs.copyFileSync(saved, model);
  });`);
  assert.match(expect(result, 1), /发生变化/);
  assert.equal(read(model), old);
});

test('清理残片：更新失败后原件所在位置被换成笔记，不能擅自搬走笔记', t => {
  const { run, model, home, root, upgrade } = lab(t);
  expect(run());
  const old = read(model);
  upgrade('models.md');
  const out = expect(run([], `once('linkSync', (_, src, dest) => dest === model, (_, src) => {
    const held = join(dirname(src), 'models.md');
    fs.renameSync(held, join(home, '另存的原件'));
    fs.writeFileSync(held, note, { flag: 'wx' });
    throw new Error('模拟放入新版失败');
  });`), 1);
  assert.match(out, /BotSchool：模拟放入新版失败/);
  const [work] = workDirs(root);
  assert.ok(work && out.includes(work), out);
  assert.equal(read(join(work, 'models.md')), note);
  assert.equal(read(join(home, '另存的原件')), old);
  assert.ok(!existsSync(model));
});

test('清理残片：移走前编辑器用新文件保存，卸载应把刚移走的笔记放回原处', t => {
  const { run, model, root } = lab(t);
  expect(run());
  const out = expect(run(['--uninstall'], `once('renameSync', (_, p) => p === model, move => {
    const saved = join(home, '编辑器存档');
    fs.writeFileSync(saved, note); fs.renameSync(saved, model); move();
  });`), 1);
  assert.match(out, /发生变化/);
  assert.ok(existsSync(model), out);
  assert.equal(read(model), note);
  assert.deepEqual(workDirs(root), []);
});

test('清理残片：新版刚放入就被改写，不能删掉原件', t => {
  const { run, model, upgrade } = lab(t);
  expect(run());
  const old = read(model);
  upgrade('models.md');
  const out = expect(run([], `once('linkSync', (_, src, dest) => dest === model, link => {
    link(); fs.writeFileSync(model, note);
  });`), 1);
  assert.equal(read(model), note);
  const held = out.match(/保留的原件：([^\r\n]+)/)?.[1];
  assert.ok(held, out);
  assert.equal(read(held), old);
});

test('清理残片：硬链接失败时临时文件被另存替换，不能再按原文件复制', t => {
  const { run, model, root, upgrade } = lab(t);
  expect(run());
  const old = read(model);
  upgrade('models.md');
  const out = expect(run([], `once('linkSync', (_, src, dest) => dest === model, (_, src) => {
    const saved = join(home, '原来的临时文件');
    fs.renameSync(src, saved); fs.copyFileSync(saved, src);
    throw Object.assign(new Error('不能硬链接'), { code: 'ENOTSUP' });
  });`), 1);
  assert.match(out, /BotSchool：.*发生变化/);
  assert.equal(read(model), old);
  const [work] = workDirs(root);
  assert.ok(work && out.includes(work), out);
  assert.equal(read(join(work, '.new.tmp')), old + '\n新版教材');
});

test('清理残片：新版放入后，读完原件时用户刚保存笔记', t => {
  const { run, model, root, upgrade } = lab(t);
  expect(run());
  upgrade('models.md');
  const result = run([], `once('linkSync', (_, src, dest) => dest === model, (link, src) => {
    link();
    once('readFileSync', (_, p) => p === join(dirname(src), 'models.md'), (read, p) => {
      const bytes = read(); fs.writeFileSync(p, note); return bytes;
    });
  });`);
  assert.match(result.output, /命中测试点：readFileSync/);
  const [work] = workDirs(root);
  assert.ok(work, result.output);
  assert.equal(read(join(work, 'models.md')), note);
  assert.match(expect(result, 1), /发生变化[\s\S]*保留的原件/);
  assert.ok(read(model).endsWith('新版教材'));
});

// 硬链接放回成功后才会尝试清理另一个名字。另存会替换原处的文件。
const saveAgain = `const next = join(home, '另存笔记');
  fs.writeFileSync(next, '第二次保存'); fs.renameSync(next, model);`;

test('清理残片：放回后重试删除期间用户再次保存，两次保存都要保留', t => {
  const { run, model, root } = lab(t);
  expect(run());
  const out = expect(run(['--uninstall'], `
    once('renameSync', (_, p) => p === model, move => { fs.writeFileSync(model, note); move(); });
    once('unlinkSync', (_, p) => basename(p) === 'models.md', () => {
      ${saveAgain}
      throw Object.assign(new Error('暂时被占用'), { code: 'EBUSY' });
    });`), 1);
  assert.match(out, /命中测试点：unlinkSync/);
  assert.equal(read(model), '第二次保存');
  const [work] = workDirs(root);
  assert.ok(work, out);
  const held = join(work, 'models.md');
  assert.equal(read(held), note);
  assert.match(out, /发生变化[\s\S]*保留的原件/);
  assert.ok(out.includes(held), out);
});

test('清理残片：重试时刚读完放回的文件，用户又保存了一次', t => {
  const { run, model } = lab(t);
  expect(run());
  const out = expect(run(['--uninstall'], `
    once('renameSync', (_, p) => p === model, move => { fs.writeFileSync(model, note); move(); });
    once('unlinkSync', (_, p) => basename(p) === 'models.md', () => {
      once('readFileSync', (_, p) => p === model, read => {
        const bytes = read(); ${saveAgain} return bytes;
      });
      throw Object.assign(new Error('暂时被占用'), { code: 'EBUSY' });
    });`), 1);
  assert.match(out, /命中测试点：unlinkSync[\s\S]*命中测试点：readFileSync/);
  assert.equal(read(model), '第二次保存');
  const held = out.match(/保留的原件：([^\r\n]+)/)?.[1];
  assert.ok(held, out);
  assert.equal(read(held), note);
});

for (const restore of [false, true]) {
  test(`清理残片：${restore ? '准备放回笔记时' : '放入新版后'}，核对临时目录里的原件时用户在原处另存`, t => {
    const { run, model, root, upgrade } = lab(t);
    expect(run());
    const first = restore ? note : read(model);
    upgrade('models.md');
    const hook = restore ? `${noLinks('ENOTSUP')}
      once('renameSync', (_, p) => p === model, move => { fs.writeFileSync(model, note); move(); watchOriginal(); });` : `
      once('linkSync', (_, src, dest) => dest === model, link => {
        link();
        once('readFileSync', (_, p) => p === model, read => { const placed = read(); watchOriginal(); return placed; });
      });`;
    const out = expect(run(restore ? ['--uninstall'] : [], `${hook}
      function watchOriginal() {
        once('readFileSync', (_, p) => basename(p) === 'models.md' && basename(dirname(p)).startsWith('.botschool-'), readHeld => {
          const bytes = readHeld();
          ${saveAgain}
          return bytes;
        });
      }`), 1);
    if (restore) assert.match(out, /模拟硬链接失败：ENOTSUP/);
    assert.equal(read(model), '第二次保存');
    const [work] = workDirs(root);
    assert.ok(work && existsSync(join(work, 'models.md')), '第一次的内容丢了。\n' + out);
    const held = join(work, 'models.md');
    assert.equal(read(held), first);
    assert.match(out, /发生变化[\s\S]*保留的原件/);
    assert.ok(out.includes(held), out);
  });
}

test('复核：无法硬链接，安装器退出时用户再次另存，第一次笔记也应留在磁盘上', t => {
  const { run, root, model } = lab(t);
  expect(run());
  const out = expect(run(['--uninstall'], `${noLinks('ENOTSUP')}
    once('renameSync', (_, p) => p === model, move => { fs.writeFileSync(model, note); move(); });
    process.once('exit', () => {
      assert.ok(!fs.existsSync(model));
      ${saveAgain}
    });`), 1);
  assert.match(out, /模拟硬链接失败：ENOTSUP/);
  assert.equal(read(model), '第二次保存');
  assert.ok(JSON.stringify(snapshot(root)).includes(hash(note)), '第二次保存还在，但安装目录中找不到第一次笔记。\n' + out);
  const held = out.match(/保留的原件：([^\r\n]+)/)?.[1];
  assert.ok(held, out);
  assert.equal(read(held), note);
});

test('无法硬链接：不能在原处建空文件再复制，两次笔记都要保留', t => {
  const { run, root, model } = lab(t);
  expect(run());
  const second = '第二次保存';
  const out = expect(run(['--uninstall'], `${noLinks('ENOTSUP')}
    once('renameSync', (_, p) => p === model, move => { fs.writeFileSync(model, note); move(); });
    function save() {
      fs.writeFileSync(model, ${JSON.stringify(second)});
      fs.writeSync(2, '原处读回：' + fs.readFileSync(model, 'utf8') + '\\n');
    }
    // 旧实现一建好空文件就保存；不建空文件时在退出前完成同一次保存。
    process.once('exit', save);
    once('openSync', (_, p, flags) => p === model && flags === 'wx', open => {
      const fd = open();
      process.off('exit', save);
      save();
      return fd;
    });`), 1);
  assert.match(out, /模拟硬链接失败：ENOTSUP/);
  assert.ok(out.includes(`原处读回：${second}`), out);
  const held = out.match(/保留的原件：([^\r\n]+)/)?.[1];
  assert.ok(held && read(held) === note, out);
  assert.equal(read(model), second, out);
  assert.doesNotMatch(out, /命中测试点：openSync/);
  assert.deepEqual(workDirs(root), [dirname(held)]);
});

test('无法硬链接：编辑器用移走前打开的文件保存，清理时不能删掉唯一的笔记', t => {
  const { run, model, upgrade } = lab(t);
  expect(run());
  upgrade('models.md');
  const out = expect(run([], `${noLinks('ENOTSUP')}
    once('renameSync', (_, p) => p === model, (move, src, held) => {
      const editor = fs.openSync(src, 'r+');
      move();
      // 新版放不进去，触发原件恢复。
      once('openSync', (_, p, flags) => p === model && flags === 'wx', () => { throw new Error('模拟新版写入失败'); });
      function save() {
        // 编辑器只认识原来的文件句柄。最后一次核对结束后、实际删除前保存并关好文件。
        fs.ftruncateSync(editor, 0);
        fs.writeFileSync(editor, note);
        fs.fsyncSync(editor);
        fs.closeSync(editor);
        fs.writeSync(2, '原件读回：' + fs.readFileSync(held, 'utf8') + '\\n');
      }
      // 如果安装器选择留下原件，编辑器仍要完成同一次保存。
      process.once('exit', save);
      once('unlinkSync', (_, p) => p === held, remove => {
        process.off('exit', save);
        save();
        remove();
      });
    });`), 1);
  assert.match(out, /模拟硬链接失败：ENOTSUP[\s\S]*模拟新版写入失败/);
  assert.ok(out.includes(`原件读回：${note}`), out);
  onlyBackup(out, model, note);
  assert.doesNotMatch(out, /命中测试点：unlinkSync/);
});

test('无法硬链接：进程中断后检查和重装都要指出唯一的笔记在哪', t => {
  const { run, root, model } = lab(t);
  expect(run());
  const stopped = run(['--uninstall'], `${noLinks('ENOTSUP')}
    once('renameSync', (_, p) => p === model, move => { fs.writeFileSync(model, note); move(); });
    once('linkSync', (_, src, dest) => dest === model, link => {
      try { link(); } finally { process.kill(process.pid, 'SIGKILL'); }
    });`);
  assert.notEqual(stopped.status, 0);
  assert.match(stopped.output, /命中测试点：linkSync[\s\S]*模拟硬链接失败：ENOTSUP/);
  assert.ok(!existsSync(model));
  const [work] = workDirs(root);
  assert.ok(work, stopped.output);
  const held = join(work, 'models.md');
  assert.equal(read(held), note);
  const before = snapshot(root);
  const check = expect(run(['--check']), 1);
  assert.ok(check.includes(work) && check.includes('缺少文件：models.md'), check);
  assert.deepEqual(snapshot(root), before);
  for (const out of [expect(run([], noLinks('ENOTSUP'))), expect(run(['--check']))]) {
    assert.ok(out.includes(work) && out.includes('备份文件夹'), out);
  }
  assert.equal(read(held), note);
  assert.deepEqual(workDirs(root), [work]);
});

test('无法硬链接：另存同内容的新文件要保留原件，正常重试和卸载不再多留一份', t => {
  const { run, root, model, upgrade } = lab(t);
  expect(run());
  const old = read(model);
  upgrade('models.md');
  const hook = noLinks('ENOTSUP');
  const out = expect(run([], `${hook}
    once('renameSync', (_, p) => p === model, move => {
      const next = join(home, '另存');
      fs.copyFileSync(model, next);
      fs.writeSync(2, '另存文件编号：' + fs.lstatSync(next, { bigint: true }).ino + '\\n');
      fs.renameSync(next, model);
      move();
    });`), 1);
  const held = onlyBackup(out, model, old);
  assert.equal(out.match(/另存文件编号：(\d+)/)?.[1], String(lstatSync(held, { bigint: true }).ino));
  for (let i = 0; i < 3; i++) {
    assert.ok(expect(run([], hook)).includes(dirname(held)));
    assert.ok(expect(run(['--check'])).includes(dirname(held)));
    assert.deepEqual(workDirs(root), [dirname(held)]);
  }
  expect(run(['--uninstall'], hook));
  assert.deepEqual(snapshot(root), { [basename(dirname(held))]: { 'models.md': hash(old) } });
});

test('清理残片：磁盘写满后又无法查询残片长度，先说明磁盘空间不够', t => {
  const { run, model, upgrade } = lab(t);
  expect(run());
  const old = read(model);
  upgrade('models.md');
  const out = expect(run([], `${noLinks('EXDEV')}
    once('writeFileSync', copyingModel, (_, fd, bytes) => {
      fs.writeSync(fd, bytes.subarray(0, 8));
      once('fstatSync', copyingModel, () => { throw new Error('模拟读取长度失败'); });
      throw Object.assign(new Error('写满'), { code: 'ENOSPC', syscall: 'write' });
    });`), 1);
  assert.match(out, /命中测试点：fstatSync/);
  assert.match(out, /BotSchool：磁盘空间不够[\s\S]*没能清理[\s\S]*保留的原件/);
  assert.deepEqual(readFileSync(model), Buffer.from(old).subarray(0, 8));
  assert.equal(read(out.match(/保留的原件：([^\r\n]+)/)[1]), old);
});

test('清理残片：等待已超时，不再重试这个目录或为别处继续等待', t => {
  const { run, model, upgrade } = lab(t);
  expect(run());
  const old = read(model);
  upgrade('models.md');
  const out = expect(run([], `${brokenCopy}
    let now = 0, waits = 0, attempts = 0, work;
    Object.defineProperty(performance, 'now', { value: () => now });
    Atomics.wait = () => { waits++; now += 1100; };
    fs.rmdirSync = p => {
      work ??= p;
      if (p === work) attempts++;
      throw Object.assign(new Error('目录被占用'), { code: 'EBUSY' });
    };
    process.on('exit', () => fs.writeSync(2, '等待次数：' + waits + '，首个目录尝试次数：' + attempts + '\\n'));
    syncBuiltinESMExports();`), 1);
  assert.match(out, /BotSchool：模拟磁盘满/);
  onlyBackup(out, model, old);
  assert.match(out, /等待次数：1，首个目录尝试次数：1\b/);
});

test('清理残片：移除已退出进程的占位失败，不能误报另一个安装正在进行', t => {
  const { dir, run, root } = lab(t);
  const lock = join(dir, '.build-team.botschool.lock');
  const owner = join(lock, `${hash(hostname()).slice(0, 16)}-123-${'a'.repeat(36)}`);
  mkdirSync(owner, { recursive: true });
  const out = expect(run([], `process.kill = () => { throw Object.assign(new Error('进程已退出'), { code: 'ESRCH' }); };
    once('rmdirSync', (_, p) => dirname(p) === join(dir, '.build-team.botschool.lock'), () => {
      throw new Error('模拟清理旧占位失败');
    });`), 1);
  assert.match(out, /BotSchool：模拟清理旧占位失败/);
  assert.doesNotMatch(out, /另一个安装正在进行/);
  assert.ok(out.includes(lock), out);
  assert.ok(existsSync(owner) && !existsSync(root));
});

test('清理残片：已退出进程的占位里多了笔记，保留并说明原因', t => {
  const { dir, run, root } = lab(t);
  const lock = join(dir, '.build-team.botschool.lock');
  const owner = join(lock, `${hash(hostname()).slice(0, 16)}-123-${'a'.repeat(36)}`);
  mkdirSync(owner, { recursive: true });
  const file = join(owner, '笔记.md');
  writeFileSync(file, note);
  const out = expect(run([], `process.kill = () => { throw Object.assign(new Error('进程已退出'), { code: 'ESRCH' }); };`), 1);
  assert.equal(read(file), note);
  assert.ok(!existsSync(root));
  assert.doesNotMatch(out, /另一个安装正在进行/);
  assert.match(out, /占位.*不为空[\s\S]*核对/);
  assert.ok(out.includes(owner), out);
});

test('清理残片：创建占位标记失败，移除占位文件夹也失败', t => {
  const { run, dir } = lab(t);
  const lock = join(dir, '.build-team.botschool.lock');
  const out = expect(run([], `const lock = join(dir, '.build-team.botschool.lock');
    once('mkdirSync', (_, p) => dirname(p) === lock, () => { throw new Error('模拟标记创建失败'); });
    once('rmdirSync', (_, p) => p === lock, () => { throw new Error('模拟清理失败'); });`), 1);
  assert.match(out, /BotSchool：模拟标记创建失败/);
  assert.ok(out.indexOf(lock) > out.indexOf('模拟标记创建失败'), out);
  assert.deepEqual(readdirSync(lock), []);
});

test('不支持硬链接：复制失败前文件已被用户替换，两份内容都保留', t => {
  const { run, model, upgrade } = lab(t);
  expect(run());
  const old = read(model);
  upgrade('models.md');
  const result = run([], `${noLinks('EXDEV')}
    once('writeFileSync', copyingModel, (_, fd, data) => {
      fs.writeSync(fd, data.subarray(0, 8));
      fs.renameSync(model, join(home, '旧残片'));
      fs.writeFileSync(model, note, { flag: 'wx' });
      throw new Error('模拟复制失败');
    });`);
  const held = expect(result, 1).match(/保留的原件：([^\r\n]+)/)?.[1];
  assert.match(result.output, /BotSchool：模拟复制失败/);
  assert.ok(held, result.output);
  assert.equal(read(held), old);
  assert.equal(read(model), note);
});

test('不支持硬链接：放回时原处已有另一份内容，两份都保留并指出位置', t => {
  const { run, model } = lab(t);
  expect(run());
  const result = run(['--uninstall'], `${noLinks('EPERM')}
    once('renameSync', (_, p) => p === model, move => { fs.writeFileSync(model, note); move(); });
    once('linkSync', (_, src, dest) => dest === model, link => {
      fs.writeFileSync(model, '另一份内容', { flag: 'wx' });
      link();
    });`);
  const held = expect(result, 1).match(/保留的原件：([^\r\n]+)/)?.[1];
  assert.ok(held, result.output);
  assert.equal(read(held), note);
  assert.equal(read(model), '另一份内容');
});

test('不支持硬链接：发布新版时复制结果不一致，保留原件并指出位置', t => {
  const { run, model, upgrade } = lab(t);
  expect(run());
  const old = read(model);
  upgrade('models.md');
  const out = expect(run([], `${noLinks('EPERM')}
    once('writeFileSync', copyingModel, (_, fd) => fs.writeSync(fd, '另一份内容'));`), 1);
  assert.match(out, /放入文件时内容发生变化/);
  const held = out.match(/保留的原件：([^\r\n]+)/)?.[1];
  assert.ok(held, out);
  assert.equal(read(held), old);
  assert.equal(read(model), '另一份内容');
});

test('备份提醒：列出教材子目录的备份，忽略同名格式的链接、文件和无关目录', t => {
  const { run, home, root } = lab(t);
  expect(run());
  const dir = join(root, 'role-skills', 'risk-review');
  const name = '.botschool-12345678-1234-4567-89ab-123456789ab';
  const work = join(dir, name + '0');
  const link = join(root, name + '1');
  const file = join(root, name + '2');
  const other = join(root, '.botschool-notes');
  mkdirSync(work);
  writeFileSync(join(work, 'SKILL.md'), note);
  symlinkSync(home, link, linkType);
  writeFileSync(file, note);
  mkdirSync(other);
  for (const flags of [['--check'], [], ['--dry-run']]) {
    const out = expect(run(flags));
    assert.equal(out.split(work).length, 2, out);
    for (const ignored of [link, file, other]) assert.ok(!out.includes(ignored), out);
    assert.equal(read(join(work, 'SKILL.md')), note);
    assert.equal(read(file), note);
    assert.ok(lstatSync(link).isSymbolicLink());
  }
});

test('备份提醒：清单本身已移走，检查和重装也要先指出备份位置', t => {
  const { run, root, manifest } = lab(t);
  expect(run());
  const work = join(root, '.botschool-12345678-1234-4567-89ab-123456789abc');
  mkdirSync(work);
  copyFileSync(manifest, join(work, marker));
  unlinkSync(manifest);
  const before = snapshot(root);
  for (const flags of [['--check'], []]) {
    const out = expect(run(flags), 1);
    assert.ok(out.includes(work) && out.includes('找不到有效的 BotSchool 安装清单'), out);
    assert.deepEqual(snapshot(root), before);
  }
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
  const { run, dir } = lab(t);
  const out = expect(run([], `once('writeFileSync', n => n === 3, ${diskFull})`), 1);
  assert.match(out, /模拟磁盘满/);
  assert.doesNotMatch(out, /已安装或更新/);
  assert.deepEqual(readdirSync(dir), []);
  retry(t, run);
});

test('首次安装：入口刚写完就强制结束，重装后应能检查通过', t => {
  const { root, run, manifest } = lab(t);
  const stopped = run([], `once('writeFileSync', (_, p) => basename(target(p)) === 'SKILL.md' && !target(p).includes('role-skills'), write => {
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
  const { run, dir, upgrade } = lab(t);
  expect(run());
  const before = snapshot(dir);
  upgrade('models.md');
  assert.match(expect(run([], `once('writeFileSync', (_, p) => target(p).endsWith('.tmp'), ${diskFull})`), 1), /模拟磁盘满/);
  assert.deepEqual(snapshot(dir), before);
  retry(t, run);
});

test('更新：核对后用户在保存，新内容不能被临时文件覆盖', t => {
  const { run, model, upgrade } = lab(t);
  expect(run());
  upgrade('models.md');
  const result = run([], `once('writeFileSync', (_, p) => target(p).endsWith('.tmp'), write => {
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
  const result = run([], `once('writeFileSync', (_, p) => basename(target(p)) === 'models.md', write => {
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
  const { home, root, run, model, role } = lab(t);
  expect(run());
  const notes = join(home, '我的笔记');
  mkdirSync(notes);
  const mine = join(notes, '用户笔记.md');
  const link = join(home, '临时文件链接');
  const original = read(role);
  const third = join(root, '踩坑经验.md');
  const untouched = read(third);
  writeFileSync(mine, note);
  let target = mine;
  try {
    symlinkSync(target, link, 'file');
  } catch (error) {
    if (process.platform !== 'win32' || error.code !== 'EPERM') throw error;
    // Windows 的目录联接也会让 lstat 报告这是链接，不需要创建文件链接的权限。
    target = notes;
    symlinkSync(target, link, 'junction');
    t.diagnostic('本机没有创建文件链接的权限，用指向笔记文件夹的目录联接复查。');
  }
  // 原件现会先移到独占的保留目录；仍在第一份教材真正删除后替换第二份。
  const result = run(['--uninstall'], `once('unlinkSync', (_, p) => basename(p) === 'models.md', remove => {
    remove(); const path = join(root, 'roles.md');
    fs.renameSync(path, join(home, '原件.md'));
    fs.renameSync(join(home, '临时文件链接'), path);
    once('readFileSync', (_, p) => p === path, () => assert.fail('不应顺着链接读取笔记'));
  })`);
  const out = expect(result, 1);
  assert.ok(!existsSync(model), out);
  assert.ok(lstatSync(role).isSymbolicLink(), out);
  assert.equal(realpathSync.native(role), realpathSync.native(target));
  assert.equal(read(mine), note);
  assert.equal(read(join(home, '原件.md')), original);
  assert.equal(read(third), untouched);
  assert.doesNotMatch(out, /已卸载|命中测试点：readFileSync/);
  assert.match(out, /BotSchool：.*链接.*已停止：.*roles\.md/);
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
