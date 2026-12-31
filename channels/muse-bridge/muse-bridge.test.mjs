// node --test channels/muse-bridge/muse-bridge.test.mjs。只在临时目录里模拟 Muse。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync,
  realpathSync, rmSync, statSync, utimesSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = ext => fileURLToPath(new URL(`muse-bridge.${ext}`, import.meta.url));
const read = file => readFileSync(file, 'utf8');
const minutesAgo = n => new Date(Date.now() - n * 60000).toISOString();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function fixture(t) {
  const cwd = mkdtempSync(join(realpathSync.native(tmpdir()), 'BotSchool 模拟 Muse '));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const root = join(cwd, '任务 [一]');
  const path = ['-Path', root];
  const source = join(cwd, '说明 书.txt');
  const send = ['send', ...path, '-Title', '验算 一', '-InstructionsFile', '说明 书.txt'];
  const file = (dir, id) => join(root, dir, `${id}.json`);
  function cli(args, { fail = false, ps = false, preload } = {}) {
    const cmd = ps ? 'powershell.exe' : process.execPath;
    const options = ps ? ['-NoProfile', '-NonInteractive', '-File', script('ps1')] : [script('mjs')];
    if (preload) options.unshift('--import', `data:text/javascript,${encodeURIComponent(preload)}`);
    const run = spawnSync(cmd, [...options, ...args], { cwd, encoding: 'utf8' });
    if (run.error) throw run.error;
    assert.equal(run.status, fail ? 1 : 0, run.stdout + run.stderr);
    assert.equal(fail ? run.stdout : run.stderr, '');
    return (fail ? run.stderr : run.stdout).replaceAll('\r\n', '\n').replace(/\n$/, '');
  }
  const setup = options => cli(['setup', ...path], options);
  const status = (id, options) => cli(['status', ...path, ...(id ? ['-Id', id] : [])], options);
  function put(dir, id, data) {
    const temp = join(root, dir, `${id}.tmp`);
    writeFileSync(temp, JSON.stringify({ id, ...data }), { flag: 'wx' });
    renameSync(temp, file(dir, id));
  }
  function claim(id) {
    renameSync(file('inbox', id), file('processing', id));
    const task = JSON.parse(read(file('processing', id)));
    put('processing', id, { ...task, claimed_at: minutesAgo(0) });
    return task;
  }
  return { root, path, source, send, file, cli, setup, status, put, claim };
}

test('setup 建五个目录，规矩和教程相同，重复运行保留原件', t => {
  const { root, setup } = fixture(t);
  const prompts = setup();
  const readme = join(root, 'README.md');
  assert.deepEqual(readdirSync(root).sort(), ['README.md', 'inbox', 'output', 'processing', 'receipts', 'refs']);
  assert.ok(prompts.includes(`【贴给 Orca 转接 bot】\n你是 Muse 的转接员。`));
  assert.ok(prompts.includes(`【贴给 Muse 桌面版】\n请读「${readme}」`));
  assert.ok(prompts.includes(`每分钟检查一次「${join(root, 'inbox')}」`));
  const guide = read(new URL('../muse.md', import.meta.url)).replaceAll('\r\n', '\n');
  const rules = guide.match(/## 转接 bot 的规矩\n[\s\S]*?(?=\n\n## 先说好)/)[0];
  assert.equal(read(readme), rules);
  assert.deepEqual(rules.match(/\w+\/<编号>\.\w+/g), ['inbox/<编号>.tmp', 'receipts/<编号>.json', 'receipts/<编号>.tmp']);
  const ps = read(script('ps1')).replaceAll('\r\n', '\n');
  assert.ok(ps.startsWith('\uFEFF'), 'PowerShell 5.1 需要 UTF-8 BOM');
  assert.ok(ps.includes(`@'\n${rules}\n'@`));
  assert.equal(setup(), prompts);
  writeFileSync(readme, '主人自己写的规矩');
  assert.match(setup(), /内容不同，已保留/);
  assert.equal(read(readme), '主人自己写的规矩');
});

test('旧规矩只差斜杠时不提示也不重写，改过其他内容仍提醒', t => {
  const { root, setup } = fixture(t);
  const prompts = setup();
  const readme = join(root, 'README.md');
  const legacy = read(readme).replaceAll('/<编号>', '\\<编号>');
  writeFileSync(readme, legacy);
  utimesSync(readme, 1600000000, 1600000000);
  const before = statSync(readme).mtimeMs;
  const versions = process.platform === 'win32' ? [false, true] : [false];
  for (const ps of versions) {
    assert.equal(setup({ ps }), prompts);
    assert.equal(read(readme), legacy);
    assert.equal(statSync(readme).mtimeMs, before);
  }
  const changed = `${legacy}\n自定规矩：先核对交件路径。`;
  writeFileSync(readme, changed);
  for (const ps of versions) {
    assert.match(setup({ ps }), /内容不同，已保留/);
    assert.equal(read(readme), changed);
  }
});

test('缺任务夹、目录被文件占用、规矩被目录占用，都指出位置', t => {
  const { root, status, setup, send, cli } = fixture(t);
  assert.match(status(null, { fail: true }), /找不到.*inbox.*setup/);
  mkdirSync(root);
  const processing = join(root, 'processing');
  writeFileSync(processing, '保留');
  assert.match(setup({ fail: true }), /同名文件.*processing.*保留/);
  assert.equal(read(processing), '保留');
  assert.match(cli(send, { fail: true }), /找不到.*processing.*setup/);
  rmSync(processing);
  mkdirSync(join(root, 'README.md'));
  assert.match(setup({ fail: true }), /README.md 是文件夹/);
});

test('命令、参数和超时范围在写入前检查', t => {
  const { root, cli, setup, path, send, source } = fixture(t);
  setup();
  writeFileSync(source, '一道题');
  for (const args of [[], ['get', ...path], ['setup'], ['status', ...path, '-Id', ''],
    ['send', ...path, '-Title'], [...send, '-Path', root], [...send, '-Other', '1']]) {
    assert.match(cli(args, { fail: true }), /用法|缺少|编号/);
  }
  for (const limit of ['0', '-1', '1.5', 'NaN', '2147483648']) {
    assert.match(cli([...send, '-TimeoutMinutes', limit], { fail: true }), /1 到 2147483647/);
  }
  assert.deepEqual(readdirSync(join(root, 'inbox')), []);
});

test('send 保留减号开头的标题，只有紧跟已知参数或到末尾才算漏填', t => {
  const { setup, source, path, cli, file } = fixture(t);
  setup();
  writeFileSync(source, '一道题');
  const args = ['send', ...path, '-Title'];
  for (const next of [[], ['-InstructionsFile', source], ['-oUtPuT', '结果.txt']]) {
    assert.match(cli([...args, ...next], { fail: true }), /-Title 后面缺少内容/);
  }
  for (const title of ['-a 方案', '-Title 草稿', '-Other']) {
    const id = cli([...args, title, '-InstructionsFile', source]);
    assert.match(id, uuid);
    assert.equal(JSON.parse(read(file('inbox', id))).title, title);
  }
});

test('send 不接受空标题、缺失、空白或非 UTF-8 的说明', t => {
  const { root, setup, source, cli, path, send } = fixture(t);
  setup();
  assert.match(cli(['send', ...path, '-Title', ' ', '-InstructionsFile', source], { fail: true }), /派活需要/);
  assert.match(cli(send, { fail: true }), /找不到任务说明文件.*说明 书.txt/);
  writeFileSync(source, '\uFEFF  \r\n\t');
  assert.match(cli(send, { fail: true }), /说明是空的/);
  writeFileSync(source, Buffer.from([0xff, 0x80]));
  assert.match(cli(send, { fail: true }), /UTF-8/);
  assert.deepEqual(readdirSync(join(root, 'inbox')), []);
});

test('send 保留正文，任务单无 BOM，同标题也分配新编号，支持相对路径和大小写混用', t => {
  const { root, setup, source, send, file, cli } = fixture(t);
  setup();
  const text = '  1 + 2 = ?\r\n请写下「结果」🙂\n';
  writeFileSync(source, `\uFEFF${text}`);
  const id = cli(send);
  assert.match(id, uuid);
  const task = JSON.parse(read(file('inbox', id)));
  assert.match(task.created_at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{7}[+-]\d\d:\d\d$/);
  assert.ok(Math.abs(Date.parse(task.created_at) - Date.now()) < 60000);
  assert.deepEqual(task, { id, title: '验算 一', instructions: text, created_at: task.created_at, timeout_minutes: 30 });
  const next = cli(['-COMMAND', 'Send', '-path', '任务 [一]', ...send.slice(3), '-output', 'output/交 件.txt', '-TIMEOUTMINUTES', '2147483647']);
  assert.match(next, uuid);
  assert.notEqual(next, id);
  const second = JSON.parse(read(file('inbox', next)));
  assert.equal(second.output, 'output/交 件.txt');
  assert.equal(second.timeout_minutes, 2147483647);
  assert.deepEqual(readdirSync(join(root, 'inbox')).sort(), [`${id}.json`, `${next}.json`].sort());
});

test('同编号的临时文件、任务单和回执都不覆盖，派活失败不留下新文件', t => {
  const { root, setup, source, file, cli, send } = fixture(t);
  setup();
  writeFileSync(source, '一道题');
  // 只在测试子进程里固定 UUID，重现几乎不可能自然发生的撞号。
  const id = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
  const preload = `import crypto from 'node:crypto'; import { syncBuiltinESMExports } from 'node:module';
    crypto.randomUUID = () => '${id}'; syncBuiltinESMExports();`;
  for (const target of [join(root, 'inbox', `${id}.tmp`), file('inbox', id), file('processing', id),
    file('receipts', id), join(root, 'receipts', `${id}.tmp`)]) {
    writeFileSync(target, '不能动');
    assert.match(cli(send, { fail: true, preload }), /重名.*保留.*aaaaaaaa/);
    assert.equal(read(target), '不能动');
    rmSync(target);
    assert.deepEqual(readdirSync(join(root, 'inbox')), []);
  }
});

test('status 跳过半截文件，优先显示领取进度和正式回执，只按编号返回原文', t => {
  const { root, setup, source, send, status, cli, file, claim } = fixture(t);
  setup();
  writeFileSync(join(root, 'inbox', '半截.tmp'), '{');
  mkdirSync(join(root, 'inbox', '目录.json'));
  assert.equal(status(), '还没有任务。');
  assert.match(status('没有'), /找不到任务 没有.*-Path/);
  writeFileSync(source, '一道题');
  const id = cli(send);
  assert.match(status(id), /验算 一 \| 排队中（inbox）/);
  const task = claim(id);
  const temp = join(root, 'receipts', `${id}.tmp`);
  writeFileSync(temp, '{');
  assert.match(status(id), /在做（processing）.*已领/);
  const result = '  答案是 3。\n第二行：%s  ';
  const completed_at = new Date(Date.parse(task.created_at) + 65000).toISOString();
  writeFileSync(temp, `\uFEFF${JSON.stringify({ id, status: 'done', result, completed_at })}`);
  renameSync(temp, file('receipts', id));
  const summary = `${id} 验算 一 | 已交回（完成 done） | 1 分 5 秒`;
  assert.equal(status(), summary);
  assert.equal(status(id.toUpperCase()), `${summary}\n${result}`);
  assert.ok(existsSync(file('processing', id)));
});

test('Mac 和 Linux：提醒根目录下带反斜杠的回执，不移动、不当作结果', {
  skip: ['darwin', 'linux'].includes(process.platform) ? false : '只在 Mac 和 Linux 上创建带反斜杠的文件名',
}, t => {
  const { root, setup, file, status, put } = fixture(t);
  setup();
  const wrong = join(root, 'receipts\\abc.json');
  const original = JSON.stringify({ id: 'abc', status: 'done', result: '放错的答案' });
  writeFileSync(wrong, original);
  writeFileSync(join(root, 'receipts\\半截.tmp'), '{');
  mkdirSync(join(root, 'receipts\\目录.json'));
  const warning = status();
  assert.match(warning, /回执路径写错了.*receipts\\abc\.json.*Muse.*移到.*receipts\/abc\.json/);
  assert.doesNotMatch(warning, /半截|目录\.json|还没有任务|已交回/);
  assert.equal(status('ABC'), warning);
  assert.doesNotMatch(status('其他'), /路径写错了/);
  put('processing', 'abc', { title: '验算' });
  const pending = status('abc');
  assert.ok(pending.includes(warning));
  assert.match(pending, /在做（processing）/);
  assert.doesNotMatch(pending, /放错的答案|已交回/);
  assert.ok(!existsSync(file('receipts', 'abc')));
  put('receipts', 'abc', { status: 'done', result: '正式答案' });
  assert.match(status('abc'), /别覆盖。\n.*已交回.*\n正式答案$/);
  assert.equal(read(wrong), original);
});

test('超过 15 分钟提醒查队列，领取后按限时，旧任务估算，坏限时回到 30 分钟', t => {
  const { setup, status, put } = fixture(t);
  setup();
  put('inbox', 'a', { created_at: minutesAgo(16) });
  put('processing', 'b', { created_at: minutesAgo(45), claimed_at: minutesAgo(2), timeout_minutes: 1 });
  put('processing', 'c', { created_at: minutesAgo(45), claimed_at: minutesAgo(1), timeout_minutes: 5 });
  put('processing', 'd', { created_at: minutesAgo(35), timeout_minutes: '60' });
  const all = status();
  assert.match(all, /排队中.*\n  超过 15 分钟没人领/);
  assert.match(all, /已领 2 分.*\n  超时（限时 1 分钟）.*等你确认，别重发/);
  assert.match(all, /无领取时间，按派出时间估算\n  可能已超时（限时 30 分钟）/);
  assert.doesNotMatch(status('c'), /超时/);
});

test('按编号排序，处理时区、倒置时间、文件修改时间、缺原任务和阻塞回执', t => {
  const { setup, status, put, file } = fixture(t);
  setup();
  put('receipts', 'z', { status: 'blocked', result: '需要点头' });
  put('inbox', 'b', { title: '时区', created_at: '2026-01-02T08:01:00+08:00' });
  put('receipts', 'b', { status: 'done', result: '不展示', completed_at: '2026-01-02T00:00:00Z' });
  put('processing', 'a', { title: '旧任务', created_at: '坏时间' });
  put('inbox', 'a', { title: '排队' });
  put('receipts', 'a', { status: 'done', result: '不展示' });
  utimesSync(file('processing', 'a'), 1600000000, 1600000000);
  utimesSync(file('receipts', 'a'), 1600000121, 1600000121);
  assert.equal(status(), [
    'a 旧任务 | 已交回（完成 done） | 2 分 1 秒',
    'b 时区 | 已交回（完成 done） | 时间顺序有误，请检查时区',
    'z | 已交回（阻塞 blocked） | 缺原任务，等待时长未知',
  ].join('\n'));
  assert.match(status('z'), /缺原任务，等待时长未知\n需要点头$/);
});

test('PowerShell 时间戳末尾的 0.0000001 秒也计入等待时长', t => {
  const { setup, status, put } = fixture(t);
  setup();
  put('processing', 'a', { title: '验算', created_at: '2026-01-02T08:00:00.1230001+08:00' });
  put('receipts', 'a', { status: 'done', result: '3', completed_at: '2026-01-02T00:01:05.123Z' });
  assert.equal(status(), 'a 验算 | 已交回（完成 done） | 1 分 4 秒');
});

test('坏任务和坏回执逐条报错，保留进度，不泄露错误结果，不妨碍查其他任务', t => {
  const { setup, status, put, file } = fixture(t);
  setup();
  writeFileSync(file('inbox', 'a'), '[]');
  put('inbox', 'b', { id: 123 });
  put('processing', 'c', { title: '验算' });
  writeFileSync(file('receipts', 'c'), '{');
  writeFileSync(file('receipts', 'd'), Buffer.from([0xfe]));
  put('receipts', 'e', { id: '其他', status: 'done', result: '不可交回' });
  put('receipts', 'f', { status: 'pending', result: '不可交回' });
  put('receipts', 'g', { status: 'done', result: 3 });
  put('receipts', 'h', { status: 'done', result: '正常' });
  const all = status();
  assert.match(all, /a \| 异常 \| 任务 JSON 坏了/);
  assert.match(all, /b \| 异常 \| 任务编号对不上/);
  assert.match(all, /c 验算 \| 在做（processing）.*异常.*回执 JSON 坏了/);
  assert.match(all, /d \| 异常 \| 回执 JSON 坏了/);
  assert.match(all, /e \| 异常 \| 回执编号对不上/);
  assert.equal(all.match(/回执不完整/g).length, 2);
  assert.match(all, /h \| 已交回/);
  assert.doesNotMatch(status('e'), /不可交回/);
  assert.doesNotMatch(status('f'), /不可交回/);
});

for (const ps of [true, false]) {
  const direction = ps ? 'PowerShell 派活，Node 查' : 'Node 派活，PowerShell 查';
  const skip = process.platform === 'win32' ? false : '互读需要 Windows PowerShell 5.1';
  test(`Windows 互读：${direction}，两版读取同一份模拟回执`, { skip }, t => {
    const { setup, cli, send, source, status, claim, put } = fixture(t);
    const prompts = setup({ ps });
    assert.equal(setup({ ps: !ps }), prompts);
    writeFileSync(source, '请算 1 + 2。\n第二行');
    const id = cli([...send, '-Output', 'output/结果.txt', '-TimeoutMinutes', '60'], { ps });
    assert.match(id, uuid);
    assert.match(status(id, { ps: !ps }), /验算 一 \| 排队中（inbox）/);
    const task = claim(id);
    assert.equal(task.instructions, read(source));
    assert.equal(task.output, 'output/结果.txt');
    assert.equal(task.timeout_minutes, 60);
    assert.match(status(id, { ps: !ps }), /验算 一 \| 在做（processing）.*已领/);
    const completed_at = new Date(Date.parse(task.created_at) + 65000).toISOString();
    const receipt = ps ? { status: 'done', result: '等于 3。' } : { status: 'blocked', result: '请点头。' };
    put('receipts', id, { ...receipt, completed_at });
    const response = status(id);
    const extra = task.created_at.match(/\.\d{3}(\d{4})/)[1];
    assert.ok(response.includes(`1 分 ${extra === '0000' ? 5 : 4} 秒`), response);
    assert.ok(response.endsWith(`\n${receipt.result}`));
    assert.equal(status(id, { ps: true }), response);
  });
}
