// node --test scripts/release.test.mjs。所有 Git 命令都在临时仓库里运行。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { root } from './repo.mjs';

const archive = 'https://github.com/shiyimingcqu/botschool/archive/refs/tags/';
const url = version => `${archive}v${version}.tar.gz`;
const docs = ['README.md', 'README.en.md', 'ENROLL.md', 'platforms/orca.md', 'docs/en.html'];
const initial = '1.2.9';

function fixture(t) {
  const home = mkdtempSync(join(realpathSync.native(tmpdir()), 'BotSchool 版本 '));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const repo = join(home, '教材');
  // 即使从 Git 钩子调用，也不能沿用外层的 GIT_DIR、索引或签名设置。
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
  Object.assign(env, { HOME: home, USERPROFILE: home, GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: join(home, 'empty.gitconfig'), GIT_CEILING_DIRECTORIES: home });
  function run(cwd, cmd, args, expected = 0) {
    const result = spawnSync(cmd, args, { cwd, env, encoding: 'utf8' });
    if (result.error) throw result.error;
    const output = result.stdout + result.stderr;
    assert.equal(result.status, expected, `${cmd} ${args.join(' ')}\n${output}`);
    return output;
  }
  const git = (...args) => run(repo, 'git', ['-c', 'user.name=BotSchool', '-c', 'user.email=test@example.invalid', ...args]);
  const release = (args, status, options = []) => run(home, process.execPath, [...options, join(repo, 'scripts/release.mjs'), ...args], status);
  const check = (status, dir = repo) => run(home, process.execPath, [join(dir, 'scripts/check.mjs')], status);
  const read = name => readFileSync(join(repo, name), 'utf8');
  const write = (name, text) => {
    mkdirSync(dirname(join(repo, name)), { recursive: true });
    writeFileSync(join(repo, name), text);
  };
  // 仓库检查也会对照两种语言的课程、平台和页面，临时仓库沿用整套文档。
  cpSync(root, repo, { recursive: true, filter: path => !['.git', 'node_modules'].includes(basename(path)) });
  const current = JSON.parse(read('package.json')).version;
  for (const file of docs) write(file, read(file).replaceAll(url(current), url(initial)));
  write('package.json', `{"name":"botschool", "version" : "${initial}", "note":"${initial}"}\r\n`);
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-qm', '第一版');
  return { home, repo, git, release, check, read, write };
}

test('预览列出六个文件，文件、提交和标签都不动', t => {
  const { git, release, read } = fixture(t);
  const names = ['package.json', ...docs];
  const before = names.map(read);
  const preview = release(['--dry-run', 'patch']);
  assert.match(preview, /1\.2\.9 → 1\.2\.10/);
  for (const name of names) assert.ok(preview.includes(name));
  assert.deepEqual(names.map(read), before);
  assert.equal(git('status', '--porcelain'), '');
  assert.equal(git('tag'), '');
  assert.equal(git('rev-list', '--count', 'HEAD').trim(), '1');
});

test('patch、minor 和指定版本一起改完，保留格式，只打印 Git 命令', t => {
  const { git, read, release, check } = fixture(t);
  const original = read('package.json');
  git('tag', 'v1.2.9');
  for (const [arg, next] of [['patch', '1.2.10'], ['minor', '1.3.0'], ['2.0.0', '2.0.0']]) {
    const out = release([arg]);
    assert.equal(read('package.json'), original.replace(initial, next));
    for (const file of docs) assert.ok(read(file).includes(url(next)), file);
    assert.ok(out.includes(`git add package.json ${docs.join(' ')}\n`));
    assert.ok(out.includes('git commit') && out.includes(`git tag v${next}`) && out.includes('git push'));
    check();
  }
  assert.equal(git('diff', '--cached', '--name-only'), '');
  assert.equal(git('rev-list', '--count', 'HEAD').trim(), '1');
  assert.equal(git('tag').trim(), 'v1.2.9');
});

test('列出实际改动的版本文件，单独提醒没提交的教材，不混入其他改动', t => {
  const { git, write, release } = fixture(t);
  git('tag', 'v1.2.9');
  write('build-team/SKILL.md', '已经提交');
  git('commit', '-qam', '教材已提交');
  write('build-team/roles.md', '已暂存');
  git('add', 'build-team/roles.md');
  write('skills-catalog/README.md', '还没暂存');
  write('build-team/笔记.md', '不安装');
  write('docs/安装 方法.md', url(initial));
  const out = release(['patch']);
  assert.match(out, /教材还没提交/);
  assert.ok(out.includes('build-team/roles.md') && out.includes('skills-catalog/README.md'));
  assert.doesNotMatch(out, /build-team\/SKILL|笔记|git add -p/);
  assert.ok(out.includes(`git add package.json ${docs.join(' ')} 'docs/安装 方法.md'\n`));
  assert.equal(git('diff', '--cached', '--name-only').trim(), 'build-team/roles.md');
});

test('不接受相同、倒退、写错的版本或多余参数，找不到下载地址时也不改任何文件', t => {
  const { git, read, write, release, check } = fixture(t);
  for (const args of [[], ['1.2.9'], ['1.2.8'], ['1.02.10'], ['1.3'], ['patch', 'minor'], ['patch', '--push']]) {
    release(args, 1);
  }
  assert.equal(git('status', '--porcelain'), '');
  write('platforms/orca.md', '只有说明\n');
  const before = git('diff');
  assert.match(release(['minor'], 1), /platforms\/orca\.md/);
  assert.match(check(1), /platforms\/orca\.md:1: .*下载地址/);
  assert.equal(git('diff'), before);
  assert.equal(JSON.parse(read('package.json')).version, initial);
});

test('替换第三个文件失败时，恢复已更新的文件，清理临时文件', t => {
  const { home, git, read, release } = fixture(t);
  const names = ['package.json', ...docs];
  const before = names.map(read);
  // 只在这个临时仓库的子进程模拟写入失败，不依赖各系统不同的只读权限。
  const stub = join(home, '写入失败.mjs');
  writeFileSync(stub, `
    import fs from 'node:fs';
    import { syncBuiltinESMExports } from 'node:module';
    const rename = fs.renameSync;
    let count = 0;
    fs.renameSync = (...args) => {
      if (++count === 3) throw new Error('模拟文件被占用');
      return rename(...args);
    };
    syncBuiltinESMExports();
  `);
  const output = release(['patch'], 1, ['--import', pathToFileURL(stub).href]);
  assert.match(output, /模拟文件被占用.*已撤回/);
  assert.deepEqual(names.map(read), before);
  assert.equal(git('status', '--porcelain'), '');
});

test('逐条指出代码块和行内地址的文件、行号，修复多处旧地址，保留其他仓库和正文', t => {
  const { write, read, check, release } = fixture(t);
  const lines = docs.map(file => read(file).split('\n').findIndex(line => line.includes(url(initial))) + 1);
  write('README.md', read('README.md').replace(url(initial), url('1.0.1')));
  write('README.en.md', read('README.en.md').replace(url(initial), url('1.0.2')));
  const other = url('1.0.1').replace('shiyimingcqu', 'other');
  const extra = `\uFEFF另一个版本 v1.0.1 ${other}\r\n\r\n${url('1.0.1')}?x=1 和 ${url('1.1.0')}\r\n`;
  write('docs/安装.md', extra);
  write('ENROLL.md', read('ENROLL.md').replace(`refs/tags/v${initial}`, 'refs/heads/main'));
  const problems = check(1);
  for (const [i, ref] of ['v1.0.1', 'v1.0.2', 'heads/main'].entries()) {
    const line = problems.split('\n').find(s => s.startsWith(`${docs[i]}:${lines[i]}: `));
    assert.ok(line?.includes(ref) && line.includes(`v${initial}`), problems);
  }
  assert.equal(problems.match(/docs\/安装\.md:3:/g)?.length, 2);
  release(['v1.3.0']);
  assert.equal(read('docs/安装.md'), extra.replace(url('1.0.1'), url('1.3.0')).replace(url('1.1.0'), url('1.3.0')));
  check();
});

test('检查网页里的安装命令和下载链接，逐条报出文件和行号，没有下载地址也能通过', t => {
  const { write, read, check } = fixture(t);
  write('docs/about.html', '<p>课程介绍</p>');
  write('docs/other.html', url('1.0.0').replace('/botschool/', '/other/'));
  write('examples/old.html', url('1.0.0'));
  check();
  write('docs/index.html', `\n<code>npx ${url('1.0.1')} codex</code>\n${read('docs/index.html')}`);
  write('docs/en.html', `\uFEFF<h1>Install</h1>\r\n\r\n<code>npx ${url('1.0.2')} codex</code>\r\n<a href="${archive}v1.0.3.zip">Download</a>`);
  const problems = check(1);
  assert.match(problems, /docs\/index\.html:2: .*v1\.0\.1.*v1\.2\.9/);
  assert.match(problems, /docs\/en\.html:3: .*v1\.0\.2.*v1\.2\.9/);
  assert.match(problems, /docs\/en\.html:4: .*v1\.0\.3.*v1\.2\.9/);
  assert.doesNotMatch(problems, /about\.html|other\.html|old\.html/);
});

test('升版只改 docs 网页里的 BotSchool 下载地址，预览不写入，其他项目和原格式都保留', t => {
  const { write, read, check, release } = fixture(t);
  const other = url('1.0.0').replace('shiyimingcqu', 'other');
  const page = version => `\uFEFF<p>v1.0.0 ${other}</p>\r\n<code>npx ${url(version)} codex</code>\r\n<a href="${archive}v${version}.zip?x=1#top">Download</a>\r\n`;
  write('docs/example.html', page('1.0.0'));
  write('docs/guide/install.HTM', url(initial));
  write('docs/about.html', other);
  write('examples/old.html', url(initial));
  const preview = release(['patch', '--dry-run']);
  assert.match(preview, /将修改：docs\/en\.html/);
  assert.match(preview, /将修改：docs\/guide\/install\.HTM/);
  assert.doesNotMatch(preview, /index\.html|about\.html|old\.html/);
  assert.equal(read('docs/example.html'), page('1.0.0'));
  assert.ok(read('docs/en.html').includes(url(initial)));
  const output = release(['patch']);
  assert.match(output, /git add .*docs\/en\.html/);
  assert.equal(read('docs/example.html'), page('1.2.10'));
  assert.ok(read('docs/en.html').includes(url('1.2.10')));
  assert.equal(read('docs/guide/install.HTM'), url('1.2.10'));
  assert.equal(read('docs/about.html'), other);
  assert.equal(read('examples/old.html'), url(initial));
  check();
});

test('从 HEAD 标签检查未提交、暂存和已提交的教材，数字升到下一版后放行', t => {
  const { git, write, release, check } = fixture(t);
  git('tag', 'v1.2.9');
  assert.doesNotMatch(check(), /跳过/);
  write('build-team/踩坑经验.md', '新经验\n');
  assert.match(check(1), /build-team\/踩坑经验\.md/);
  git('add', 'build-team');
  assert.match(check(1), /v1\.2\.9.*版本号/);
  git('commit', '-qm', '更新教材');
  assert.match(check(1), /release\.mjs patch/);
  release(['patch']);
  check();
});

test('版本号低于标签也要拦住，错误指到 package.json 的版本号所在行', t => {
  const { git, write, check, release } = fixture(t);
  git('tag', 'v1.2.10');
  write('package.json', '{\n  "name": "botschool",\n  "version": "1.2.9"\n}\n');
  write('build-team/SKILL.md', '更新入口');
  assert.match(check(1), /package\.json:3: .*v1\.2\.10.*1\.2\.9/);
  release(['1.2.11']);
  check();
});

test('检查角色、审核清单和工具说明的改动与删除，忽略未安装的笔记和工具代码', t => {
  const { repo, git, write, check } = fixture(t);
  git('tag', 'v1.2.9');
  write('build-team/笔记.md', '不安装');
  write('tools/session-guard/guard.mjs', '// 不安装');
  git('add', '.');
  check();
  const role = 'build-team/role-skills/small-task/SKILL.md';
  write(role, '换一个任务');
  write('skills-catalog/README.md', '补充清单');
  rmSync(join(repo, 'tools/session-guard/README.md'));
  const problems = check(1);
  for (const name of [role, 'skills-catalog/README.md', 'tools/session-guard/README.md']) {
    assert.ok(problems.includes(name), problems);
  }
  assert.doesNotMatch(problems, /笔记|guard\.mjs/);
});

test('只给安装的教材升版本：防外泄说明算教材，工具、测试和 Muse 教程都不算', t => {
  const { repo, git, write, check, release, read } = fixture(t);
  git('tag', 'v1.2.9');
  write('build-team/笔记.md', '不安装');
  write('tools/session-guard/guard.mjs', '// 不安装');
  write('channels/muse.md', '[任务桥](muse-bridge/muse-bridge.mjs)');
  write('channels/muse-bridge/muse-bridge.mjs', '// 不安装');
  git('add', '.');
  // 测试代码里有故意过期的下载地址，不能当成安装命令替换。
  const example = `const old = '${url('1.0.0')}';`;
  write('tools/session-guard/guard.test.mjs', example);
  check();
  const guard = 'tools/session-guard/README.md';
  write(guard, '补充网址编码的说明');
  assert.ok(check(1).includes(guard));
  const preview = release(['patch', '--dry-run']);
  assert.ok(preview.includes(guard));
  assert.doesNotMatch(preview, /笔记|guard\.mjs|guard\.test|muse/);
  rmSync(join(repo, guard));
  const problems = check(1);
  assert.ok(problems.includes(guard), problems);
  assert.doesNotMatch(problems, /笔记|guard\.mjs|guard\.test|muse/);
  write(guard, '补充网址编码的说明');
  release(['patch']);
  assert.equal(read('tools/session-guard/guard.test.mjs'), example);
  check();
});

test('选当前分支能追溯到的最新正式版本，支持带说明的标签和未跟踪的新教材', t => {
  const { git, release, write, check } = fixture(t);
  git('tag', 'v1.2.9');
  git('switch', '-qc', 'other');
  git('commit', '-q', '--allow-empty', '-m', '其他分支');
  git('tag', 'v9.0.0');
  git('switch', '-q', 'main');
  release(['patch']);
  git('rm', '-q', 'build-team/models.md');
  git('commit', '-qam', '第二版');
  git('tag', '-a', 'v1.2.10', '-m', '第二版');
  git('tag', 'v2.0.0-beta');
  write('build-team/models.md', '新增教材');
  assert.match(check(1), /与 v1\.2\.10 相比[\s\S]*build-team\/models\.md/);
});

test('无标签、无标签的浅克隆和下载包都说明跳过，下载地址仍然要检查', t => {
  const { home, repo, git, write, read, check } = fixture(t);
  assert.match(check(), /跳过教材版本检查/);
  git('tag', 'v1.2.9');
  git('commit', '-q', '--allow-empty', '-m', '后续改动');
  const shallow = join(home, '浅克隆');
  git('clone', '-q', '--depth=1', '--no-tags', pathToFileURL(repo).href, shallow);
  assert.match(check(0, shallow), /跳过教材版本检查/);
  rmSync(join(repo, '.git'), { recursive: true, force: true });
  assert.match(check(), /跳过教材版本检查/);
  const orca = read('platforms/orca.md');
  const line = orca.split('\n').findIndex(s => s.includes(url(initial))) + 1;
  write('platforms/orca.md', orca.replace(url(initial), url('0.1.1')));
  assert.ok(check(1).split('\n').some(s => s.startsWith(`platforms/orca.md:${line}: `) && s.includes('v0.1.1')));
});
