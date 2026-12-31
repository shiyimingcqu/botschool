// node --test channels/ask-dot/ask-dot.test.mjs
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('ask-dot.ps1', import.meta.url));
const id = 'D235958'; // 第一轮在年末发起，等两秒就跨月。
const handle = 'terminal-test';
const history = 'Your Dot\n  23:40 dot │ 上一轮的回答';
const question = `  23:59 you │ [${id}] 你好`;
const answer = `${question}\n  00:00 dot │ ${id} 收到了 ${id}-END`;
const up = '\x1b[5~';
const powershellTimeout = 90_000; // 真实时间，和脚本内快进的等待时间分开。

// 用系统自带的 .NET Framework 编译一个真正收 argv 的小程序。用 .cmd 会让
// cmd.exe 再解释一次引号和换行。它只把参数逐个传回本机测试，原样打印回信。
const fakeSource = `
using System;
using System.IO.Pipes;
using System.Text;
class FakeOrca {
  static void Main(string[] args) {
    using (var pipe = new NamedPipeClientStream(".", Environment.GetEnvironmentVariable("TEST_PIPE"))) {
      pipe.Connect(5000);
      var fields = Array.ConvertAll(args, s => Convert.ToBase64String(Encoding.UTF8.GetBytes(s)));
      var bytes = Encoding.ASCII.GetBytes(String.Join(" ", fields) + "\\n");
      pipe.Write(bytes, 0, bytes.Length);
      Environment.ExitCode = pipe.ReadByte();
      pipe.CopyTo(Environment.ExitCode == 0 ? Console.OpenStandardOutput() : Console.OpenStandardError());
    }
  }
}`;

// 每次都在执行脚本的同一个 PowerShell 进程里查路径。只在该进程内让时钟
// 跳过等待；脚本的日期计算、重试、超时和跨进程互斥照常运行。
const bootstrap = `
  $ErrorActionPreference = 'Stop'
  if ($PSVersionTable.PSVersion.Major -ne 5 -or $PSVersionTable.PSVersion.Minor -ne 1) { throw 'Need Windows PowerShell 5.1' }
  # Load only the built-in commands we need. A missing command can otherwise scan every installed module.
  $PSModuleAutoLoadingPreference = 'None'
  Import-Module Microsoft.PowerShell.Utility, Microsoft.PowerShell.Management
  $cmd = Get-Command orca
  if ($cmd.CommandType -ne 'Application' -or $cmd.Path -ne $env:FAKE_ORCA) { throw 'Refusing to run without fake orca.exe' }
  if ($env:TEST_MISSING) {
    $env:PATH = $env:TEMP
    if (Get-Command orca -CommandType Application -ErrorAction SilentlyContinue) { throw 'Expected an empty PATH' }
  }
  $global:clock = [datetime]'2026-12-31T23:59:58'
  if ($env:TEST_FETCH) { $global:clock = $global:clock.AddMinutes(10) }
  function Get-Date([string]$Format) {
    if ($Format) { return $global:clock.ToString($Format, [cultureinfo]::InvariantCulture) }
    return $global:clock
  }
  function Start-Sleep([int]$Seconds) {
    if ($env:TEST_STATIC_SCREEN) { $Seconds = 30 }
    $global:clock = $global:clock.AddSeconds($Seconds)
  }
  # Keep the real Windows mutex, but never contend with a live Dot conversation.
  function New-Object([string]$TypeName, [object[]]$ArgumentList) {
    if ($TypeName -eq 'Threading.Mutex') {
      if ($ArgumentList[1] -cne 'Global\\botschool-ask-dot') { throw 'Unexpected mutex name' }
      $ArgumentList[1] += '-' + $env:TEST_GROUP
    }
    Microsoft.PowerShell.Utility\\New-Object -TypeName $TypeName -ArgumentList $ArgumentList
  }
  $options = @{}
  if ($env:TEST_FILE) { $options.MessageFile = $env:TEST_FILE }
  if ($env:TEST_LOCK_FILE) { $lock = [IO.File]::Open($env:TEST_FILE, 'Open', 'Read', 'None') }
  if ($env:TEST_MESSAGE) { $options.Message = $env:TEST_MESSAGE }
  if ($env:TEST_HAS_FETCH) { $options.FetchId = [string]$env:TEST_FETCH }
  if ($env:TEST_CLOSE) { $options.Close = $true }
  $ErrorActionPreference = 'Continue'
  & $env:TEST_SCRIPT -LogDir $env:TEST_LOG -TimeoutSeconds 8 @options
  exit $LASTEXITCODE
`;

let root, fake, powershellDir;
let serial = 0;

function terminal({ reuse, fetch, created = handle, createOutput, pages = [answer], screen, input = text => text }) {
  let inDot = !!reuse, draft = '', submitted = '', confirmed = false, page = 0;
  return function respond([group, action, ...args]) {
    assert.equal(group, 'terminal');
    if (action === 'create') return createOutput ?? JSON.stringify({ result: { terminal: { handle: created } } });
    assert.deepEqual(args.slice(0, 2), ['--terminal', handle]);
    if (action === 'close') return '';
    if (action === 'send') {
      assert.equal(args[2], '--text');
      assert.equal(args.length, 4, '整段话应当只占一个参数');
      const text = args[3];
      if (text === up) page = Math.min(page + 1, pages.length - 1);
      else if (text === '\x1b') page = 0;
      else if (text === '\x03' || text === '\x15') draft = '';
      else if (text === '\r') {
        if (draft === '/dot') inDot = true;
        else submitted = draft;
        draft = '';
      } else draft = text;
      return '';
    }
    assert.equal(action, 'read');
    if (args[2] === '--json') return JSON.stringify({ result: { terminal: { draft: input(draft) } } });
    if (screen) return screen({ sent: !!submitted, draft, page });
    if (!inDot) return draft === '/dot' ? 'draft: "/dot"' : '? for shortcuts';
    if (submitted && !confirmed) {
      confirmed = true;
      // 短问题能看见开头，长问题只剩最后一行；下一屏才是回答。
      return submitted.length > 1000 ? `Your Dot\n           │ ${submitted.split('\n').at(-1)}`
        : `Your Dot\n  23:59 you │ ${submitted.split('\n')[0]}`;
    }
    return submitted || fetch ? `Your Dot\n${pages[page]}` : history;
  };
}

// 一个终端配一条本机命名管道。两个进程同时运行时各自记录，互不串话。
async function run({ message = '你好', file, extra = '', reuse = handle, worktree = '',
  fetch, close = false, group, missing, locked, explicit, breakLog, staticScreen, timeout = powershellTimeout, ...scenario } = {}) {
  const dir = mkdtempSync(join(root, 'case '));
  const log = join(dir, 'log');
  const savedLog = join(dir, 'before-failure');
  const pipe = `ask-dot-${process.pid}-${++serial}`;
  const calls = [];
  // 只有整段等待都不变的画面才快进；仍要至少读两次，验证等待和立即失败的区别。
  const respond = terminal({ reuse, fetch, ...scenario, screen: staticScreen ? () => staticScreen : scenario.screen });
  let failure;
  const server = createServer(async socket => {
    try {
      let line = '';
      while (!line.endsWith('\n')) line += (await once(socket, 'data'))[0];
      const args = line.slice(0, -1).split(' ').map(s => Buffer.from(s, 'base64').toString());
      calls.push(args);
      if (breakLog === 'after' && args.at(-1) === '\r') {
        renameSync(log, savedLog);
        writeFileSync(log, ''); // 模拟按了回车后，日志目录突然不能写了。
      }
      const reply = await respond(args);
      socket.end(typeof reply === 'string' ? '\x00' + reply : '\x01' + reply.error);
    } catch (err) {
      failure ??= err;
      socket.end('\x01');
    }
  });
  server.listen(`\\\\.\\pipe\\${pipe}`);
  await once(server, 'listening');
  try {
    // 不继承机器上的 PATH、DOT_*、登录信息或用户目录。假命令找不到就停。
    const env = {
      SystemRoot: process.env.SystemRoot, PATH: root, PATHEXT: '.EXE', USERPROFILE: dir, TEMP: dir, TMP: dir,
      PSModulePath: join(powershellDir, 'Modules'),
      FAKE_ORCA: fake, TEST_PIPE: pipe, TEST_GROUP: group ?? pipe, TEST_SCRIPT: script, TEST_LOG: log,
      TEST_HAS_FETCH: fetch !== undefined ? '1' : '', TEST_FETCH: fetch ?? '', TEST_MESSAGE: explicit,
      TEST_MISSING: missing ? '1' : '', TEST_LOCK_FILE: locked ? '1' : '',
      TEST_STATIC_SCREEN: staticScreen ? '1' : '',
      TEST_CLOSE: close ? '1' : '', DOT_MESSAGE: message, DOT_WORKTREE: worktree, DOT_HANDLE: reuse,
      DOT_FROM: '测试员', DOT_EXTRA: extra, DOT_CODEX: 'fake-codex',
    };
    if (file !== undefined) {
      env.TEST_FILE = join(dir, '原话.txt');
      if (file !== null) writeFileSync(env.TEST_FILE, file);
    }
    if (breakLog === 'before') writeFileSync(log, '');
    const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', bootstrap];
    const { code, stdout, stderr, killed } = await new Promise(resolve => {
      execFile(join(powershellDir, 'powershell.exe'), args, { cwd: dir, env, timeout }, (err, stdout, stderr) =>
        resolve({ code: err ? err.code : 0, stdout, stderr, killed: err?.killed }));
    });
    if (failure) throw failure;
    assert.ok(!killed, `PowerShell 在 ${timeout / 1000} 秒内没有结束，假终端收到了 ${calls.length} 次调用`);
    const sends = calls.filter(([, op]) => op === 'send').map(args => args.at(-1));
    assert.ok(!stderr, `退出 ${code}，回车 ${sends.includes('\r')}，正文 ${sends[0]?.slice(0, 24)}，${stdout.slice(0, 200)}\n${stderr.slice(0, 300)}`);
    assert.ok(stdout.trim(), `PowerShell 没有返回结果，退出码 ${code}`);
    assert.doesNotMatch(stdout.trim(), /[\r\n]/, '只应返回一行 JSON');
    const result = JSON.parse(stdout.trim());
    assert.equal(result.id, result.error?.startsWith('invalid fetch id;') ? null : fetch ?? id);
    assert.ok(Number.isInteger(result.seconds) && result.seconds >= 0);
    const folder = breakLog === 'after' ? savedLog : log;
    const files = breakLog === 'before' ? [] : readdirSync(folder).sort();
    const rows = files.flatMap(name => readFileSync(join(folder, name), 'utf8').trim().split('\n').map(JSON.parse));
    for (const row of rows) {
      assert.equal(row.id, result.id);
      assert.equal(row.from, '测试员');
    }
    if (breakLog) assert.equal(result.logFailed, true);
    else {
      assert.equal(rows.at(-1).event, result.ok ? 'done' : 'failed');
      assert.equal(rows.at(-1).text, result.ok ? result.reply : result.error);
    }
    return { code, result, calls, sends, files, rows, events: rows.map(row => row.event) };
  } finally {
    server.close();
  }
}

function success({ code, result }, reply) {
  assert.equal(code, 0, result.error);
  assert.equal(result.ok, true);
  assert.equal(result.error, null);
  assert.equal(result.handle, handle);
  assert.equal(result.reply, reply);
}

function failed({ code, result, events }, expectedCode, error, before = []) {
  assert.equal(code, expectedCode, JSON.stringify(result));
  assert.equal(result.ok, false);
  assert.equal(result.reply, null);
  assert.equal(result.error, error);
  assert.deepEqual(events, [...before, 'failed']);
}

test('Windows PowerShell 5.1 脚本只含 ASCII', () => {
  assert.doesNotMatch(readFileSync(script, 'utf8'), /[^\x00-\x7f]/);
});

test('退出码和每条错误原文都与说明表双向一致', () => {
  const ps = readFileSync(script, 'utf8');
  const doc = readFileSync(new URL('SKILL.md', import.meta.url), 'utf8');
  const rows = [...doc.matchAll(/^\| (\d+) \| `([^`]+)` \| [^|]+ \|\r?$/gm)];
  assert.deepEqual(new Set(rows.map(m => m[1])), new Set([...ps.matchAll(/\bexit (\d+)\b/g)].map(m => m[1])));
  const errors = [...ps.matchAll(/Out-Result \$false \$null '([^']+)'; exit (\d+)/g)].map(m => `${m[2]}:${m[1]}`);
  assert.deepEqual(rows.map(m => `${m[1]}:${m[2]}`).sort(), ['0:null', ...new Set(errors)].sort());
});

describe('用假终端问 Dot', { skip: process.platform !== 'win32', concurrency: 2 }, () => {
  before(() => {
    root = mkdtempSync(join(realpathSync.native(tmpdir()), 'ask-dot '));
    fake = join(root, 'orca.exe');
    powershellDir = join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0');
    const csc = join(process.env.SystemRoot, 'Microsoft.NET/Framework/v4.0.30319/csc.exe');
    writeFileSync(join(root, 'fake.cs'), fakeSource);
    execFileSync(csc, ['/nologo', '/out:orca.exe', 'fake.cs'], { cwd: root, stdio: 'inherit' });
  });
  after(() => { if (root) rmSync(root, { recursive: true, force: true, maxRetries: 3 }); });

  describe('防止误发和漏报', { concurrency: 1 }, () => {
    const unreadable = 'cannot read message file; nothing was sent';
    const badId = 'invalid fetch id; expected DHHmmss; nothing was sent';
    const controls = 'message or extra contains control characters; nothing was sent';
    const long = 'message too long after escaping; shorten it; nothing was sent';
    for (const [name, options, error] of [
      ['文件不存在', { file: null }, unreadable],
      ['文件被独占', { file: '新内容', locked: true }, unreadable],
      ['文件不是有效的 UTF-8', { file: Buffer.from([0xff, 0x80]) }, unreadable],
      ['同时传文件和显式消息', { file: '文件', explicit: '另一句' }, 'choose either -Message or -MessageFile; nothing was sent'],
      ['文件含 Esc', { file: '一\x1b[5~二' }, controls],
      ['消息含 Ctrl+C', { message: '一\x03二' }, controls],
      ['附言含退格', { extra: '一\b二' }, controls],
      ['编号是正则', { fetch: 'D.*' }, badId],
      ['编号不是有效时间', { fetch: 'D246060' }, badId],
      ['空编号不能变成发送', { fetch: '' }, badId],
      ['中文超过 Windows 命令行长度', { file: '中'.repeat(33000) }, long],
      ['原文不长但反斜杠和引号转义后超长', { file: '\\"'.repeat(8300) }, long],
    ]) {
      test(`${name}，不发旧消息也不碰终端`, async () => {
        const r = await run({ message: '旧消息', ...options });
        failed(r, 2, error);
        assert.deepEqual(r.calls, []);
      });
    }

    test('正常的中文、表情、换行和制表符保留', async () => {
      const r = await run({ file: '嗨🙂\r\n\t下一行', extra: '好🙂\r再见' });
      success(r, '收到了');
      assert.ok(r.sends[0].startsWith(`[${id}] 嗨🙂\n\t下一行\n(好🙂\n再见 `));
    });

    test('命令不存在时只返回一行 JSON', async () => {
      const r = await run({ missing: true, close: true });
      failed(r, 4, 'orca command not found; nothing was sent');
      assert.deepEqual(r.calls, []);
    });

    test('创建终端的输出不是 JSON', async () => {
      const r = await run({ reuse: '', worktree: 'path:fake', createOutput: 'broken json!' });
      failed(r, 4, 'terminal was not created');
      assert.deepEqual(r.calls.map(c => c[1]), ['create']);
    });

    test('复用终端读失败，第一次就停', async () => {
      const r = await run({ screen: () => ({ error: 'terminal not found' }) });
      failed(r, 9, 'terminal unavailable; if closed, open a new one; nothing was sent');
      assert.deepEqual(r.calls.map(c => c[1]), ['read']);
    });

    test('回车后终端失联，不能说没发过', async () => {
      const r = await run({ screen: ({ sent }) => sent ? { error: 'terminal not found' } : history });
      failed(r, 9, 'terminal unavailable; read the chat before sending again', ['sending']);
      assert.deepEqual(r.sends.slice(1), ['\r']);
    });

    test('发送前无法记账，拒绝打字', async () => {
      const r = await run({ breakLog: 'before' });
      assert.equal(r.code, 10);
      assert.equal(r.result.ok, false);
      assert.equal(r.result.error, 'cannot write the log; nothing was sent');
      assert.deepEqual(r.sends, []);
    });

    test('回车后日志写不进，保留成功回答并明确标出记账失败', async () => {
      const r = await run({ breakLog: 'after' });
      success(r, '收到了');
      assert.deepEqual(r.events, ['sending']);
      assert.deepEqual(r.sends.slice(1), ['\r']);
    });
  });

  test('新建终端、进入 Dot、发一次、收回答、按发送月份记账、关闭终端', async () => {
    const r = await run({ reuse: '', worktree: 'path:fake', close: true });
    success(r, '收到了');
    assert.equal(r.calls[0][1], 'create');
    assert.ok(r.calls[0].includes('path:fake'));
    assert.deepEqual(r.sends.slice(0, 3), ['\x15', '/dot', '\r']);
    assert.ok(r.sends[3].startsWith(`[${id}] 你好\n`));
    assert.deepEqual(r.sends.slice(4), ['\r']);
    assert.deepEqual(r.calls.at(-1), ['terminal', 'close', '--terminal', handle]);
    assert.deepEqual(r.events, ['sending', 'sent', 'done']);
    assert.deepEqual(r.files, ['2027-01.jsonl']);
    assert.equal(r.rows[0].text, '你好');
  });

  test('已有终端：原样传中文、双引号、反斜杠、换行、缩进和附言', async () => {
    const message = String.raw`请读 "C:\我的 文档\" 和 \\"原话"` + '\r\n  下一行\n\t末行\\';
    const extra = '请说"中文"';
    const r = await run({ message, extra });
    success(r, '收到了');
    assert.equal(r.sends[0].split('\n(')[0], `[${id}] ${message.replace('\r\n', '\n')}`);
    assert.ok(r.sends[0].includes(`\n(${extra} `));
    assert.deepEqual(r.sends.slice(1), ['\r']);
    assert.equal(r.rows[0].text, message);
    assert.ok(r.calls.every(([, op]) => op === 'read' || op === 'send'));
  });

  test('从 UTF-8 文件发代码，首行缩进和末尾换行都保留', async () => {
    const file = '    print("你好")\n  下一行\n';
    const r = await run({ file });
    success(r, '收到了');
    assert.equal(r.sends[0].split('\n(')[0], `[${id}] ${file}`);
    assert.equal(r.rows[0].text, file);
  });

  test('分条回复：排除上一轮、已读提示，保留各段和折行的链接', async () => {
    const page = [history, question, '  00:00 dot │ 先看这里', '           │ Read 00:01',
      `  00:01 dot │ ${id} [说明](https://example.org/`, '           │ path)',
      `           │ ${id}-`, '           │ END'].join('\n');
    const r = await run({ pages: [page] });
    success(r, '先看这里\n\n[说明](https://example.org/path)');
  });

  test('最后一条消息只有结束标记，也能收齐前面的回答', async () => {
    const r = await run({ pages: [`${question}\n  00:00 dot │ ${id} 第一条\n  00:01 dot │ 第二条\n  00:02 dot │ ${id}-END`] });
    success(r, '第一条\n\n第二条');
  });

  test('正文里比结束标记更长的单词不会截断回答', async () => {
    const text = `例子是 ${id}-ENDING，还有下一句。`;
    const r = await run({ pages: [`${question}\n  00:00 dot │ ${id} ${text} ${id}-END`] });
    success(r, text);
  });

  for (const gap of [false, true]) {
    test(gap ? '翻页接不上，标出可能缺行' : '翻三屏，重叠的行只取一次，最后回到底部', async () => {
      const lines = (...values) => values.map(v => `           │ ${v}`).join('\n');
      const pages = [lines(6, 7, 8, 9, `${id}-END`), lines(3, 4, 5, 6, 7, 8),
        `${question}\n  00:00 dot │ ${id} 1\n${gap ? lines(2) : lines(2, 3, 4, 5)}`];
      const r = await run({ pages });
      success(r, `1\n2\n${gap ? '[lines may be missing here]\n' : ''}3\n4\n5\n6\n7\n8\n9`);
      assert.deepEqual(r.sends.slice(1), ['\r', up, up, '\x1b']);
    });
  }

  test('缺少消息或工作目录时不碰终端', async () => {
    for (const [options, error] of [[{ message: '' }, 'no message'], [{ file: ' \t\n' }, 'no message'], [{ reuse: '' }, 'no worktree']]) {
      const r = await run(options);
      failed(r, 2, error);
      assert.deepEqual(r.calls, []);
    }
  });

  test('终端没建成就停，启动没完成也不打字', async () => {
    const start = { reuse: '', worktree: 'path:fake' };
    const missing = await run({ ...start, created: '' });
    failed(missing, 4, 'terminal was not created');
    assert.deepEqual(missing.calls.map(c => c[1]), ['create']);
    const slow = await run({ ...start, staticScreen: 'starting', close: true });
    failed(slow, 4, 'Codex did not become ready; a person should look at the terminal');
    assert.ok(slow.calls.filter(([, op]) => op === 'read').length >= 2);
    assert.deepEqual(slow.sends, []);
    assert.equal(slow.calls.at(-1)[1], 'close');
  });

  test('没进 Dot 聊天，一个字也不发', async () => {
    const r = await run({ staticScreen: '? for shortcuts' });
    failed(r, 5, 'not in the Dot conversation; nothing was sent');
    assert.ok(r.calls.length >= 2 && r.calls.every(([, op]) => op === 'read'));
  });

  test('输入框一直为空，可以重打，绝不能回车', async () => {
    const r = await run({ input: () => '' });
    failed(r, 7, 'the text did not reach the input box; nothing was sent', ['sending']);
    assert.ok(r.sends.length > 0 && r.sends.every(s => s.startsWith(`[${id}] 你好`)));
  });

  test('长文被折叠成粘贴字数，确认长度后只发一次', async () => {
    const message = '正文'.repeat(600);
    const r = await run({ message, input: text => text && `[Pasted Content ${text.length} chars]` });
    success(r, '收到了');
    assert.ok(r.sends[0].startsWith(`[${id}] ${message}\n`));
    assert.deepEqual(r.sends.slice(1), ['\r']);
  });

  test('按了回车却没看到自己的话，提示核对，不能重发', async () => {
    const r = await run({ screen: () => history });
    failed(r, 8, 'not confirmed as sent; read the chat before sending again', ['sending']);
    assert.deepEqual(r.sends.slice(1), ['\r']);
  });

  test('超时后按原编号取回，只读不重发，最后关闭终端', async () => {
    const r = await run({ pages: [`${question}\n  00:00 dot │ 还在做 D000000-END`] });
    failed(r, 6, 'timed out; Dot may still be working, so read the chat before sending again', ['sending', 'sent']);
    assert.deepEqual(r.sends.slice(1), ['\r']);
    const later = await run({ fetch: r.result.id, close: true });
    success(later, '收到了');
    assert.deepEqual(later.events, ['done']);
    assert.ok(later.calls.slice(0, -1).every(([, op]) => op === 'read'));
    assert.equal(later.calls.at(-1)[1], 'close');
  });

  test('两个进程同时问，后来的报 busy，连终端都不碰', async () => {
    const group = `busy-test-${process.pid}`;
    let second;
    // 第一位的真实耗时还包括第二个 PowerShell 进程从启动到退出的时间。
    const first = await run({ group, timeout: 2 * powershellTimeout, screen: async ({ sent }) => {
      // 第一位已经持锁，在它读到画面前让第二位跑完，避开计时竞态。
      second ??= await run({ group, message: '第二位', close: true });
      return sent ? answer : history;
    } });
    success(first, '收到了');
    failed(second, 3, 'busy: another bot is talking to Dot');
    assert.deepEqual(second.calls, []);
  });
});
