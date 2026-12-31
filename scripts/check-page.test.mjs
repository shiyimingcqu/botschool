// node --test scripts/check-page.test.mjs。用独立的 Node 进程模拟浏览器，不需要安装浏览器。
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { findBrowsers, withBrowsers } from './check-page.mjs';

// 整个函数交给子进程执行。用消息通知父进程写完了，避免靠猜测写入耗时判断是否卡住。
function fakeBrowser() {
  const { homedir, tmpdir } = require('node:os');
  const name = process.argv[1];
  if (name === 'hang') {
    console.error('忽略非本机地址 ws://192.0.2.1:12345/devtools/browser/abcd-1234');
    console.error('在等调试地址');
    process.on('SIGTERM', () => {});
    setInterval(() => {}, 1000);
  } else if (name === 'quiet' || name === 'disconnect') {
    if (name === 'disconnect') console.error('DevTools listening on ws://127.0.0.1:12345/devtools/browser/abcd-1234');
  } else if (name === 'bad' || name === 'worse') {
    console.error('这行太早了');
    for (let i = 0; i < 20; i++) console.error(i);
    console.error(`个人目录 ${homedir()}，临时目录 ${tmpdir()}`);
    process.stderr.write(`${name} 无法启动`); // 最后一行没有换行，也要收到。
    process.exitCode = name === 'bad' ? 21 : 22;
  } else {
    process.on('message', () => process.disconnect());
    process.stderr.write('DevTools listening on ws://127.0.0.1:12345/devtools/browser/ab');
    setTimeout(() => {
      process.stderr.write('cd-1234\r\n');
      process.stderr.write('x'.repeat(2 ** 21), () => process.send('写完了'));
    }, 50);
  }
}

function browsers(t, names, { jobs = 1, timeout = 5000 } = {}) {
  const attempts = [], warnings = [];
  function spawnBrowser(name, args, options) {
    assert.ok(!args.includes('--no-sandbox'));
    assert.ok(args.includes('--remote-debugging-address=127.0.0.1'));
    const temp = options.env.TMPDIR;
    assert.equal(dirname(temp), tmpdir());
    assert.match(basename(temp), /^botschool-page-/);
    assert.ok(args.includes(`--user-data-dir=${join(temp, 'profile')}`));
    const mode = name === 'partial' && attempts.length === 1 ? 'bad' : name;
    const child = spawn(process.execPath, ['-e', `(${fakeBrowser})()`, mode, ...args], {
      ...options, stdio: [...options.stdio, 'ipc'],
    });
    const flushed = new Promise(resolve => child.once('message', resolve));
    attempts.push({ name, child, temp, flushed });
    return child;
  }
  async function connectBrowser(endpoint) {
    const { child, flushed } = attempts.at(-1);
    assert.equal(endpoint, 'ws://127.0.0.1:12345/devtools/browser/abcd-1234');
    assert.equal(await flushed, '写完了');
    return { close: async () => child.send('停止') };
  }
  t.after(() => {
    for (const { child, temp } of attempts) {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill('SIGKILL');
        assert.fail('假浏览器还在运行');
      }
      if (existsSync(temp)) {
        rmSync(temp, { recursive: true, force: true });
        assert.fail('浏览器的临时文件夹没有删除');
      }
    }
  });
  const run = check => withBrowsers(names, jobs, check ?? (() => {}), {
    spawnBrowser, connectBrowser, timeout, warn: message => warnings.push(message),
  });
  return { run, attempts, warnings };
}

test('Linux 按顺序尝试已安装的浏览器，同一个程序的两个名字只试一次', () => {
  const installed = new Map([
    ['/usr/bin/microsoft-edge', '/opt/edge'], ['/usr/bin/google-chrome', '/opt/chrome'],
    ['/usr/bin/google-chrome-stable', '/opt/chrome'], ['/usr/bin/chromium', '/opt/chromium'],
  ]);
  const paths = findBrowsers('linux', file => installed.get(file));
  assert.deepEqual(paths, ['/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium']);
  assert.deepEqual(findBrowsers('linux', () => undefined), []);
});

test('启动命令本身失败也要报原因，隐藏路径并删除临时目录', async () => {
  let temp;
  const spawnBrowser = (_, args, options) => {
    temp = options.env.TMPDIR;
    return spawn(join(temp, 'missing-browser'), args, options);
  };
  await assert.rejects(withBrowsers([join(homedir(), 'browser')], 1, assert.fail, { spawnBrowser }), ({ message }) => {
    assert.match(message, /<HOME>.*browser.*<TEMP>.*missing-browser.*ENOENT/);
    assert.ok(!message.includes(temp));
    return true;
  });
  assert.ok(!existsSync(temp));
});

test('提前退出：保留退出码和最后几行，隐藏个人目录和临时目录', async t => {
  const { run } = browsers(t, ['bad']);
  await assert.rejects(run(), ({ message }) => {
    assert.match(message, /bad.*提前退出.*退出码 21/s);
    assert.match(message, /个人目录 <HOME>，临时目录 <TEMP>/);
    assert.match(message, /bad 无法启动/);
    assert.doesNotMatch(message, /这行太早了|botschool-page-/);
    for (const dir of [homedir(), tmpdir()]) assert.ok(!message.includes(dir));
    return true;
  });
});

test('没写报错就以 0 退出，也要判为启动失败', async t => {
  const { run } = browsers(t, ['quiet']);
  await assert.rejects(run(), /quiet.*提前退出.*退出码 0.*没有错误输出/s);
});

test('地址已发出，但还没连上就退出，也能报出退出码', async t => {
  const { run } = browsers(t, ['disconnect']);
  await assert.rejects(run(), /disconnect.*提前退出.*退出码 0.*DevTools listening/s);
});

test('一直没有调试地址：超时后结束进程，报出退出信息和最后的报错', async t => {
  const { run } = browsers(t, ['hang'], { timeout: 1500 });
  await assert.rejects(run(), /hang.*超时.*(?:信号 SIGKILL|退出码 \d+).*在等调试地址/s);
});

test('调试地址分两段到，读到完整地址后还能排空大量报错', async t => {
  const { run, attempts } = browsers(t, ['good']);
  await run(lanes => assert.equal(lanes.length, 1));
  assert.equal(attempts.length, 1);
});

test('第一个启动失败，清理后换第二个，留下第一次的报错', async t => {
  const { run, attempts, warnings } = browsers(t, ['bad', 'good', 'unused']);
  await run(() => assert.ok(!existsSync(attempts[0].temp)));
  assert.deepEqual(attempts.map(a => a.name), ['bad', 'good']);
  assert.match(warnings.join('\n'), /bad 无法启动/);
});

test('都启动失败，按尝试顺序逐个报出原因', async t => {
  const { run } = browsers(t, ['bad', 'worse']);
  await assert.rejects(run(), /bad.*退出码 21.*bad 无法启动.*worse.*退出码 22.*worse 无法启动/s);
});

test('第二组启动失败，先关闭第一组，改用同一个备用浏览器跑两组', async t => {
  const { run, attempts } = browsers(t, ['partial', 'good'], { jobs: 2 });
  await run(() => {
    assert.deepEqual(attempts.map(a => a.name), ['partial', 'partial', 'good', 'good']);
    for (const { child, temp } of attempts.slice(0, 2)) {
      assert.ok(child.exitCode !== null || child.signalCode !== null);
      assert.ok(!existsSync(temp));
    }
  });
});

test('页面检查失败：原样报错，不换浏览器，两组进程和临时目录都清理', async t => {
  const { run, attempts } = browsers(t, ['good', 'unused'], { jobs: 2 });
  const failure = Error('复制按钮失效');
  await assert.rejects(run(async () => { throw failure; }), err => err === failure);
  assert.deepEqual(attempts.map(a => a.name), ['good', 'good']);
  assert.notEqual(attempts[0].temp, attempts[1].temp);
});
