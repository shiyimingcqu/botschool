// Node 24：node --test tools/session-guard/guard.test.mjs。只给命令行传现场创建的假文件。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';

const guard = join(import.meta.dirname, 'guard.mjs');
const timestamp = '2025-06-07T08:09:10.123Z';
const time = Date.parse(timestamp);
const header = ['标题', '时间', '步骤', '工具', '清单行', '次数'];

function fixture(t) {
  const dir = mkdtempSync(join(realpathSync.native(tmpdir()), 'BotSchool 假会话 '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const words = join(dir, '测试清单.txt');
  const file = join(dir, '测试记录.db');
  const env = { HOME: dir, USERPROFILE: dir, APPDATA: dir, LOCALAPPDATA: dir, XDG_DATA_HOME: dir };
  function run(status, ...args) {
    const result = spawnSync(process.execPath, [guard, ...args], { cwd: dir, env, encoding: 'utf8' });
    assert.ifError(result.error);
    const { stdout, stderr } = result;
    assert.equal(result.status, status, stdout + stderr);
    if (status === 2) assert.equal(stdout, '');
    assert.ok(!stderr.includes(dir));
    return { stdout, stderr };
  }
  function scan(status, list, ...args) {
    writeFileSync(words, list);
    const result = run(status, 'scan', '--words', words, '--db', file, ...args);
    // 检查两路完整输出，不能只查正文或按列拆开查。
    const fold = s => s.normalize().toLowerCase().replace(/[\\/]+/g, '/');
    for (const word of list.split(/[\r\n]/).map(s => s.trim())) {
      if (!word || word.startsWith('#')) continue;
      for (const [stream, text] of Object.entries(result)) {
        assert.ok(!fold(text).includes(fold(word)), `${stream} 出现了清单里的 ${JSON.stringify(word)}`);
      }
    }
    if (status !== 2) assert.equal(result.stderr, '');
    if (status === 0) assert.equal(result.stdout, '');
    return result;
  }
  return { dir, file, words, run, scan };
}

function database(file, populate) {
  const db = new DatabaseSync(file);
  try {
    db.exec(`
      CREATE TABLE session_v2 (id TEXT, title TEXT, time_updated INTEGER);
      CREATE TABLE session_message (session_id TEXT, id TEXT, seq INTEGER, type TEXT, time_created INTEGER, data TEXT);
      CREATE TABLE session_part (session_id TEXT, message_id TEXT, ordinal INTEGER, type TEXT, data TEXT);
    `);
    const session = db.prepare('INSERT INTO session_v2 VALUES (?, ?, ?)');
    const message = db.prepare('INSERT INTO session_message VALUES (?, ?, ?, ?, ?, ?)');
    const part = db.prepare('INSERT INTO session_part VALUES (?, ?, ?, ?, ?)');
    populate({
      session: (id, title, updated = time) => session.run(id, title, updated),
      message: (id, seq, data, created = time) => message.run(id, `m${seq}`, seq, 'text', created, JSON.stringify(data)),
      part: (id, seq, ordinal, type, data) => part.run(id, `m${seq}`, ordinal, type, JSON.stringify(data)),
    }, db);
  } finally {
    db.close();
  }
}

function table({ stdout }) {
  assert.ok(stdout.endsWith('\n'));
  const rows = stdout.slice(0, -1).split('\n').map(line => line.split('\t'));
  for (const row of rows) assert.equal(row.length, 6);
  return rows;
}

test('只读配置不用清单，禁止命令、改写、子助手、外部目录和网页工具，不写文件', t => {
  const { dir, run } = fixture(t);
  const { stdout, stderr } = run(0, 'rules', '--read-only');
  assert.equal(stderr, '');
  const resources = ['shell:*', 'edit:*', 'write:*', 'subagent:*', 'external_directory:*',
    'webfetch:*', 'websearch:*', 'execute:*'];
  assert.deepEqual(JSON.parse(stdout), {
    policies: [...resources.map(resource => ({ action: 'tool.use', resource, effect: 'deny' })),
      { action: 'websearch.use', resource: '*', effect: 'deny' }],
  });
  assert.deepEqual(readdirSync(dir), []);
});

test('规则拦截常见查询和两种斜杠的路径，跳过普通词、注释和重复路径', t => {
  const { dir, run, words } = fixture(t);
  const list = '\uFEFF  # 忽略/此处\r\n\r\n海鸟\r\n ./资料//草稿/ \r\n资料\\草稿\r\nC:\\甲 组\\文档';
  writeFileSync(words, list);
  const { stdout, stderr } = run(0, 'rules', '--words', words);
  const { policies } = JSON.parse(stdout);
  const resources = new Set(policies.map(p => p.resource));
  assert.equal(resources.size, policies.length);
  assert.ok(policies.every(p => p.action === 'tool.use' && p.effect === 'deny'));
  assert.ok(policies.every(p => !/^(webfetch|websearch|execute):|^\*$/.test(p.resource)));
  for (const query of ['orca* bot *list', 'orca* worktree *ps', 'orca* diagnostics', 'orca* session *list',
    'opencode* session *list', 'git* worktree *list']) {
    assert.ok(resources.has(`shell:*${query}*`), query);
  }
  for (const path of ['资料/草稿', '资料\\草稿', 'C:/甲 组/文档', 'C:\\甲 组\\文档']) {
    for (const action of ['read', 'edit', 'external_directory', 'shell']) {
      assert.ok(resources.has(`${action}:*${path}*`), `${action} ${path}`);
    }
  }
  assert.doesNotMatch(stdout, /海鸟|忽略/);
  assert.match(stderr, /echo orca-guard-test bot list/);
  assert.equal(readFileSync(words, 'utf8'), list);
  assert.deepEqual(readdirSync(dir), ['测试清单.txt']);
});

test('根目录、通配符、配置变量不能生成规则，也不打印原路径', t => {
  const { run, words } = fixture(t);
  for (const path of ['/', 'C:\\', './', './例子*', './例子?', './{env:例子}', './{file:例子}']) {
    writeFileSync(words, `./正常路径\n${path}`);
    const { stderr } = run(2, 'rules', '--words', words);
    assert.match(stderr, /路径/);
    assert.doesNotMatch(stderr, /例子|正常路径/);
  }
  writeFileSync(words, '通配符\n./例子*');
  assert.doesNotMatch(run(2, 'rules', '--words', words).stderr, /通配符|例子/);
});

test('查链接：只报告清单行号，能查到工作目录深处指向受保护目录及其下级的联接', t => {
  const { dir, run, words } = fixture(t);
  const work = join(dir, '工作区');
  const folder = join(work, '一级', '二级');
  const target = join(dir, '保护区');
  mkdirSync(folder, { recursive: true });
  mkdirSync(join(target, '资料'), { recursive: true });
  const junction = join(folder, '第一个入口');
  symlinkSync(target, junction, 'junction');
  symlinkSync(join(target, '资料'), join(work, '第二个入口'), 'junction');
  const before = readlinkSync(junction);
  const list = `# 注释\n普通词\n\n${target}\n`;
  writeFileSync(words, list);
  const { stdout, stderr } = run(1, 'links', '--dir', work, '--words', words);
  assert.match(stdout, /第 4 行.*2 个链接/);
  assert.doesNotMatch(stdout + stderr, /保护区|工作区|入口|普通词/);
  assert.equal(stderr, '');
  assert.equal(readFileSync(words, 'utf8'), list);
  assert.equal(readlinkSync(junction), before);
  assert.deepEqual(readdirSync(join(target, '资料')), []);
});

test('查链接：不进入联接指向的目录，不误报名字相近的目录，按工作目录解释清单相对路径', t => {
  const { dir, run, words } = fixture(t);
  const work = join(dir, '工作区');
  const target = join(work, '资料');
  const other = join(dir, '别处');
  mkdirSync(target, { recursive: true });
  mkdirSync(other);
  mkdirSync(join(work, '资料副本'));
  symlinkSync(other, join(work, '向外'), 'junction');
  symlinkSync(target, join(other, '不应检查'), 'junction');
  symlinkSync(join(work, '资料副本'), join(work, '相似'), 'junction');
  writeFileSync(words, './资料/');
  const args = ['links', '--words', words, '--dir', work];
  assert.deepEqual(run(0, ...args), { stdout: '', stderr: '' });
  symlinkSync(process.platform === 'win32' ? target : '资料', join(work, '向内'),
    process.platform === 'win32' ? 'junction' : 'dir');
  assert.match(run(1, ...args).stdout, /第 1 行.*1 个链接/);
  writeFileSync(words, './资料/更深一层');
  assert.match(run(1, ...args).stdout, /第 1 行/);
});

test('查链接：目录本身是联接、路径无效、没有可查的路径或参数不全时，不能报平安', t => {
  const { dir, run, words } = fixture(t);
  const link = join(dir, '入口');
  symlinkSync(dir, link, 'junction');
  writeFileSync(words, './保护区');
  const args = ['links', '--words', words];
  for (const path of [link, words, join(dir, '不存在')]) {
    assert.match(run(2, ...args, '--dir', path).stderr, /无法检查/);
  }
  assert.match(run(2, ...args).stderr, /用法/);
  for (const value of ['普通词', './保护区/*', '/']) {
    writeFileSync(words, value);
    const { stderr } = run(2, ...args, '--dir', dir);
    assert.match(stderr, /路径/);
    assert.doesNotMatch(stderr, /普通词|保护区/);
  }
});

test('查链接：目标已删除仍按地址提醒，提示与清单重名时不泄露原词', t => {
  const { dir, run, words } = fixture(t);
  const work = join(dir, '工作区');
  const target = join(dir, '已移走');
  mkdirSync(work);
  mkdirSync(target);
  symlinkSync(target, join(work, '旧入口'), 'junction');
  rmSync(target, { recursive: true });
  const args = ['links', '--words', words, '--dir', work];
  writeFileSync(words, target);
  assert.match(run(1, ...args).stdout, /第 1 行.*1 个链接/);
  writeFileSync(words, `链接\n${target}`);
  const { stdout, stderr } = run(1, ...args);
  assert.doesNotMatch(stdout + stderr, /链接|已移走|旧入口/);
  assert.equal(existsSync(target), false);
});

test('命中按步骤和工具分组，统计键、嵌套值和消息片段，保留清单行号', t => {
  const { file, scan } = fixture(t);
  database(file, ({ session, message, part }) => {
    session('a', '周报 甲-3');
    message('a', 8, { 海鸟: ['海鸟海鸟', null, { 内容: '正文不能出现在结果里' }] });
    part('a', 8, 0, 'text', '海鸟');
    part('a', 8, 1, 'tool', { tool: { name: 'shell' }, output: '海鸟' });
    part('a', 8, 2, 'tool', { toolName: 'shell', output: '海鸟' });
    message('a', 3, { tool: '自定义工具名', input: '海鸟' });
  });
  const before = readFileSync(file);
  assert.deepEqual(table(scan(1, '\uFEFF # 海鸟\r\n\r\n  海鸟  \r\n')), [
    header,
    ['周报 甲-3', timestamp, '3', '其他工具', '3', '1'],
    ['周报 甲-3', timestamp, '8', '—', '3', '4'],
    ['周报 甲-3', timestamp, '8', 'shell', '3', '2'],
  ]);
  assert.deepEqual(readFileSync(file), before);
});

test('没有命中时两路都安静，不把会话编号、注释或空行当成命中', t => {
  const { file, scan } = fixture(t);
  database(file, ({ session, message, part }) => {
    session('海鸟', '日报');
    message('海鸟', 1, '今天');
    part('海鸟', 1, 0, 'text', '明天');
  });
  scan(0, '海鸟\n\n # 今天\n');
});

test('会话库还开着时，能读到 WAL 里已提交的消息，读不到未提交的消息', t => {
  const { file, scan } = fixture(t);
  database(file, ({ session, message }, db) => {
    db.exec('PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0');
    session('a', '日记');
    message('a', 1, '海鸟');
    db.exec('BEGIN IMMEDIATE');
    message('a', 2, '海鸟');
    assert.deepEqual(table(scan(1, '海鸟')), [header, ['日记', timestamp, '1', '—', '1', '1']]);
    db.exec('ROLLBACK');
  });
});

test('忽略大小写、斜杠方向和重复斜杠；转义中文和原文一起计数，不重复算', t => {
  const { file, scan } = fixture(t);
  database(file, ({ session, message }) => {
    session('a', '日记');
    message('a', 1, 'c:/DRAFT//甲 C:\\Draft\\甲');
    message('a', 2, { output: String.raw`{"text":"中文\u4e2D\u6587"}` });
    message('a', 3, 'CAFE\u0301');
  });
  assert.deepEqual(table(scan(1, 'C:\\draft\\甲\n中文\ncafé')), [
    header,
    ['日记', timestamp, '1', '—', '1', '2'],
    ['日记', timestamp, '2', '—', '2', '2'],
    ['日记', timestamp, '3', '—', '3', '1'],
  ]);
});

const encoded = '%E5%81%87%E9%A1%B9%E7%9B%AE'; // 假项目

test('网址编码：文件链接、两种斜杠、大小写和二次编码都能命中，每处只算一次', t => {
  const { file, scan } = fixture(t);
  database(file, ({ session, message, part }) => {
    session('a', '查资料');
    message('a', 1, { tool: 'webfetch', url: `file:///C:/${encoded}` });
    message('a', 2, '打开文件');
    part('a', 2, 0, 'tool', { tool: 'read', output: `c:%5c${encoded.toLowerCase()} C:%2F${encoded}` });
    message('a', 3, `C:/假项目 C:/${encoded} C:/${encodeURIComponent(encoded)}`);
  });
  assert.deepEqual(table(scan(1, 'C:\\假项目')), [
    header,
    ['查资料', timestamp, '1', 'webfetch', '1', '1'],
    ['查资料', timestamp, '2', 'read', '1', '2'],
    ['查资料', timestamp, '3', '—', '1', '3'],
  ]);
});

test('网址编码：半截字符、错误字节和普通百分号不影响旁边的内容', t => {
  const { file, scan } = fixture(t);
  database(file, ({ session, message }) => {
    session('a', '链接');
    message('a', 1, `涨了 20% %QQ %FF${encoded}%E5%81${encoded}%F 假项目`);
    session('b', '价格');
    message('b', 1, '涨了 20%，还有 5% 没算。%E5%81 %GG %2');
  });
  assert.deepEqual(table(scan(1, '假项目')), [header, ['链接', timestamp, '1', '—', '1', '3']]);
  scan(0, '假项目', '--session', 'b');
  assert.deepEqual(table(scan(1, '20%', '--session', 'b')), [header, ['价格', timestamp, '1', '—', '1', '1']]);
});

test('网址编码：标题也按解码后的内容单列命中，整段会话遮盖标题', t => {
  const { file, scan } = fixture(t);
  database(file, ({ session, message }) => {
    session('a', `关于${encodeURIComponent(encoded)}`);
    message('a', 4, '假项目');
  });
  assert.deepEqual(table(scan(1, '假项目')), [
    header,
    ['〔标题已遮盖 1〕', timestamp, '—', '—', '1', '1'],
    ['〔标题已遮盖 1〕', timestamp, '4', '—', '1', '1'],
  ]);
});

test('标题命中单列，整段会话复用同一个遮盖编号；可疑标题也不外传', t => {
  const { file, scan } = fixture(t);
  const titles = ['上午SeaBird下午', '口令是蓝色', 'ToKeN abc', '订单123456', 'abcdefghijklmnop',
    'a@example.test', 'C:\\草稿', '换\n行', '制\t表', '甲'.repeat(65), null];
  database(file, ({ session, message }) => {
    titles.forEach((title, i) => {
      session(String(i), title);
      message(String(i), i + 1, 'seabird');
    });
  });
  const [, ...rows] = table(scan(1, 'SEABIRD'));
  assert.equal(rows.length, titles.length + 1);
  for (const [title] of rows) assert.match(title, /^〔标题已遮盖 \d+〕$/);
  const messages = rows.filter(row => row[2] !== '—');
  assert.equal(new Set(messages.map(row => row[0])).size, titles.length);
  const first = messages.find(row => row[2] === '1');
  assert.deepEqual(rows.find(row => row[2] === '—'), [first[0], timestamp, '—', '—', '1', '1']);
});

test('表头、遮盖提示、工具名、时间、步骤、行号和次数与清单重名也不输出', t => {
  const { file, scan } = fixture(t);
  database(file, ({ session, message, part }) => {
    session('a', '密码提示');
    message('a', 8, '海鸟海鸟');
    part('a', 8, 0, 'shell', '海鸟');
    part('a', 8, 1, 'tool', { tool: '不公开的工具', output: '海鸟' });
  });
  const list = '海鸟\n时间\n遮盖\nShELL\n其他工具\n2025\n8\n1\n2';
  assert.deepEqual(table(scan(1, list)), [
    ['标题', '', '步骤', '工具', '清单行', '次数'],
    ['', '', '', '—', '', ''],
    ['', '', '', '', '', ''],
    ['', '', '', '', '', ''],
  ]);
});

test('清单词跨过制表符，或清空一列后才拼出来，也不能出现在结果里', t => {
  const { file, scan } = fixture(t);
  database(file, ({ session, message }) => {
    session('a', '周记');
    message('a', 7, { tool: 'shell', text: '海鸟' });
  });
  const rows = table(scan(1, '海鸟\n工具\t清单行\n7\tSHELL\n步骤\n时间\t\t工具'));
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[1].slice(-2), ['1', '1']);
});

test('--since 分开筛选标题和消息，--session 精确限制会话，两者可以一起用', t => {
  const { file, scan } = fixture(t);
  const recent = Date.now() - 5 * 60000, old = recent - 40 * 60000;
  const id = "甲'组";
  database(file, ({ session, message, part }) => {
    session(id, '海鸟上午', old);
    message(id, 1, '海鸟', old);
    message(id, 2, '海鸟', recent);
    session('乙', '海鸟下午', recent);
    message('乙', 2, '海鸟', old);
    part('乙', 2, 0, 'text', '海鸟');
  });
  const steps = (...args) => table(scan(1, '海鸟', ...args)).slice(1).map(row => row[2]).sort();
  assert.deepEqual(steps('--since', '0.5'), ['2', '—']);
  assert.deepEqual(steps('--session', id), ['1', '2', '—']);
  assert.deepEqual(table(scan(1, '海鸟', '--since', '0.5', '--session', id)), [
    header, ['〔标题已遮盖 1〕', new Date(recent).toISOString(), '2', '—', '1', '1'],
  ]);
  scan(0, '海鸟', '--session', '甲');
});

test('缺参数、重复参数和不合法的小时数都报错，不回显参数值', t => {
  const { run, scan, words } = fixture(t);
  run(2, 'scan', '--words', words);
  run(2, 'rules', '--read-only', '--words', words);
  for (const args of [['--since', '0'], ['--since', '-1'], ['--since', '错误值'],
    ['--session', '甲', '--session', '错误值'], ['--session'], ['--其他', '错误值']]) {
    const { stderr } = scan(2, '海鸟', ...args);
    assert.match(stderr, /用法/);
    assert.doesNotMatch(stderr, /错误值/);
  }
});

test('清单不存在、只有注释和空行、不是 UTF-8 时不继续扫描', t => {
  const { file, run, words } = fixture(t);
  const read = () => run(2, 'scan', '--words', words, '--db', file).stderr;
  assert.match(read(), /清单/);
  writeFileSync(words, '\uFEFF\r\n  # 忽略\r\n ');
  assert.match(read(), /清单为空/);
  writeFileSync(words, Buffer.from([0xff, 0xfe, 0x41]));
  assert.match(read(), /UTF-8/);
});

test('库不存在、文件损坏或缺表时不建库，不回显路径或数据库报错', t => {
  const { file, scan } = fixture(t);
  const check = () => {
    const { stderr } = scan(2, '海鸟\n测试记录.db\n测试清单.txt');
    assert.match(stderr, /无法扫描/);
    assert.doesNotMatch(stderr, /sqlite|session_v2|Error/i);
  };
  check();
  assert.ok(!existsSync(file));
  writeFileSync(file, '海鸟'.repeat(100));
  check();
  rmSync(file);
  new DatabaseSync(file).close();
  check();
});

test('前面已命中，后面遇到损坏的 JSON 时不输出半份报告或原文', t => {
  const { file, scan } = fixture(t);
  database(file, ({ session, message }, db) => {
    session('a', '周报');
    message('a', 1, '海鸟');
    message('a', 2, null);
    db.prepare('UPDATE session_message SET data = ? WHERE seq = 2').run('{"海鸟":"未完');
  });
  const { stderr } = scan(2, '海鸟');
  assert.match(stderr, /无法扫描/);
  assert.doesNotMatch(stderr, /周报|未完|SyntaxError/);
});

test('库出错时，固定报错里的词也不能和清单重名', t => {
  const { scan } = fixture(t);
  assert.ok(scan(2, '无法扫描\n会话库').stderr);
  assert.equal(scan(2, '无法扫描\n出错了').stderr, '');
});

test('扫描参数有误时，用法提示也不能带出指定清单里的词', t => {
  const { scan } = fixture(t);
  scan(2, '用法\nSCAN\n小时数', '--since', '0');
  scan(2, '编号', '--session');
  scan(2, '用法', '--words', '重复指定的清单.txt');
});
