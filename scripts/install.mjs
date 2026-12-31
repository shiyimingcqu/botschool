#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync, fstatSync, linkSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync,
  renameSync, rmdirSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { homedir, hostname } from 'node:os';
import { basename, dirname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const locations = new Map([
  ['claude-code', '.claude/skills'],
  ['codex', '.agents/skills'],
  ['antigravity', '.gemini/config/skills'],
  ['opencode', '.config/opencode/skills'],
  ['openclaw', '.openclaw/skills'],
  ['workbuddy', '.workbuddy/skills'],
  ['cursor', '.cursor/skills'],
  ['gemini-cli', '.gemini/skills'],
  ['copilot-cli', '.copilot/skills'],
]);

const aliases = new Map([
  ['claude', 'claude-code'], ['gemini', 'gemini-cli'], ['copilot', 'copilot-cli'],
  ['github-copilot', 'copilot-cli'], ['github-copilot-cli', 'copilot-cli'],
]);

const help = `用法：botschool <平台> [--dir 文件夹] [--check | --uninstall] [--dry-run] [--allow-downgrade]
平台：${[...locations.keys(), 'orca'].join('、')}。
反重力用 antigravity，GitHub Copilot CLI 用 copilot-cli。也可用 --platform 指定平台。
默认安装或更新 build-team。--dir 指定存放技能的文件夹，可单独使用。
Orca 必须用 orca --dir 指定已有的 bot 家目录，工具会在里面的 skills 下安装。
--check 只检查教材文件是否齐全且与当前版本一致。--uninstall 只删除未被修改的安装文件。
--dry-run 预览安装、更新或卸载，不改文件。
--allow-downgrade 确认用旧版教材替换已装的新版。`;

const verify = new Map([
  ['openclaw', '运行 openclaw skills info build-team，核对技能的来源和可用状态。'],
  ['workbuddy', '在 WorkBuddy 的“技能 → 已安装”里查找 build-team，确认开关已打开。'],
  ['cursor', '在 Cursor 的 Agent 聊天框里输入 /，搜索 build-team。'],
  ['gemini-cli', '在 Gemini CLI 里输入 /skills reload，再输入 /skills list 查找 build-team。'],
  ['copilot-cli', '在 GitHub Copilot CLI 里输入 /skills reload，再输入 /skills get build-team 核对路径。'],
]);

// 这些客户端也读 Codex 使用的个人技能目录。只比较已知的默认位置。
const sharedReaders = new Map([
  ['gemini-cli', 'Gemini CLI 优先使用 ~/.agents/skills 里的那份。'],
  ['openclaw', 'OpenClaw 使用默认状态目录时，优先使用 ~/.agents/skills 里的那份。'],
  ['cursor', 'Cursor 会读这两个目录，哪份优先，官方没写明。'],
  ['copilot-cli', 'GitHub Copilot CLI 会读这两个目录，哪份优先，官方没写明。'],
]);

function warnDuplicates(platform, root) {
  if (platform !== 'codex' && !sharedReaders.has(platform)) return;
  const home = homedir();
  const folder = name => `${locations.get(name)}/build-team`;
  if (relative(root, join(home, folder(platform)))) return;
  for (const [reader, priority] of sharedReaders) {
    if (platform !== 'codex' && platform !== reader) continue;
    const other = platform === 'codex' ? reader : 'codex';
    const dir = folder(other);
    const path = join(home, dir, 'SKILL.md');
    try {
      checkDirs(home, dir);
      if (!stat(path)?.isFile()) continue;
    } catch {
      console.log(`提醒：无法查看这个位置是否还有同名技能：${path}`);
      continue;
    }
    console.log(`提醒：另一份 build-team 在 ${path}。${priority}`);
    console.log(`本次只处理当前目录。如果另一份也是本工具装的，用新版运行 node scripts/install.mjs ${other} 更新它；用 npx 时把最后的平台名换成 ${other}。`);
  }
}

function options() {
  const { values, positionals, tokens } = parseArgs({
    allowPositionals: true, tokens: true,
    options: {
      platform: { type: 'string' }, dir: { type: 'string' },
      check: { type: 'boolean' }, uninstall: { type: 'boolean' },
      'allow-downgrade': { type: 'boolean' },
      'dry-run': { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) return { help: true };
  const flags = tokens.filter(t => t.kind === 'option').map(t => t.name);
  if (new Set(flags).size !== flags.length || positionals.length + Number(values.platform !== undefined) > 1) {
    throw new Error('请只指定一个平台，每个选项只写一次。');
  }
  if (values.check && (values.uninstall || values['dry-run'])) throw new Error('--check 请单独使用。');
  const name = (values.platform ?? positionals[0])?.toLowerCase();
  const platform = aliases.get(name) ?? name;
  const dir = values.dir;
  if (dir !== undefined && !dir.trim()) throw new Error('--dir 不能为空。');
  if (platform === 'orca' && !dir) throw new Error('Orca 请用 --dir 指定目标 bot 的家目录。');
  if (!locations.has(platform) && platform !== 'orca' && !(platform === undefined && dir)) {
    throw new Error(`请选择支持的平台，或只用 --dir 自行指定技能文件夹。\n${help}`);
  }
  const base = dir ? resolve(dir.replace(/^~(?=[/\\]|$)/, () => homedir())) : homedir();
  if (dir && dirname(base) === base) throw new Error('--dir 不能用盘根或文件系统的根目录，请选一个子文件夹。');
  const sub = platform === 'orca' ? 'skills' : dir ? '' : locations.get(platform);
  if (platform === 'orca' && !stat(base)?.isDirectory()) throw new Error(`请指定已有的 bot 家目录：${base}`);
  checkDirs(base, sub);
  if (dir) {
    let parent = base;
    while (!stat(parent) && dirname(parent) !== parent) parent = dirname(parent);
    const actual = join(realpathSync.native(parent), relative(parent, base));
    if (relative(base, actual)) console.log(`提醒：上层目录经过链接，真实位置：${actual}`);
  }
  return {
    platform, root: join(base, sub, 'build-team'), hint: verify.get(platform),
    allowDowngrade: values['allow-downgrade'],
    check: values.check, remove: values.uninstall, dry: values['dry-run'],
  };
}

// 只有当前版本列出的教材可以新增或覆盖；旧清单额外记录的文件只能核对和清理。
const repo = fileURLToPath(new URL('../', import.meta.url));
const roles = ['interface-check', 'release-check', 'risk-review', 'run-approved', 'small-task', 'verify-numbers'];
const catalog = 'skills-catalog/README.md';
const guard = 'tools/session-guard/README.md';
const files = [
  'models.md', 'roles.md', '踩坑经验.md',
  ...roles.map(role => `role-skills/${role}/SKILL.md`), catalog, guard,
  'SKILL.md', // 配套资料齐备之后再写入口
];
// 仓库检查也用这份清单，新增教材时只需在这里登记一次。
const sourceOf = file => file === catalog || file === guard ? file : `build-team/${file}`;
export const materialSources = files.map(sourceOf);
const marker = '.botschool-install.json';
const hash = data => createHash('sha256').update(data).digest('hex');
const stat = path => lstatSync(path, { throwIfNoEntry: false });
const identity = path => lstatSync(path, { bigint: true, throwIfNoEntry: false });
const same = (a, b) => a && b && a.dev === b.dev && a.ino === b.ino;

function material(file) {
  const source = sourceOf(file);
  checkDirs(repo, posix.dirname(source));
  const path = join(repo, source);
  if (!stat(path)?.isFile()) throw new Error(`教材源文件缺失或类型不对：${source}`);
  let text = readFileSync(path, 'utf8');
  // 两个跨目录引用改用技能内的副本，避免在其他技能旁边写文件。
  if (file === 'SKILL.md') {
    text = text.replace(`https://github.com/shiyimingcqu/botschool/blob/main/${catalog}`, `[审核清单](${catalog})`);
  }
  if (file === '踩坑经验.md') text = text.replace(`(../${guard})`, `(${guard})`);
  if (file === guard) {
    text = `> 这里只附说明。运行示例需要 [BotSchool 仓库中的检查脚本](https://github.com/shiyimingcqu/botschool/blob/main/tools/session-guard/guard.mjs)。\n\n${text}`;
  }
  return text;
}

// lstat 不跟随符号链接或 Windows 目录联接。只检查选定目录及其内部路径。
function checkDirs(base, sub) {
  let path = base;
  for (const part of ['', ...sub.split('/').filter(Boolean)]) {
    path = join(path, part);
    const info = stat(path);
    if (info && !info.isDirectory()) throw new Error(`不是普通目录，已停止：${path}`);
  }
}

function validVersion(value) {
  return typeof value === 'string' && /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/.test(value) &&
    value.split('.').every(n => Number.isSafeInteger(Number(n)));
}

function manifest(files, materialVersion) {
  // undefined 不写入 JSON，旧版清单仍能按原文校验。
  const data = { owner: 'shiyimingcqu/botschool/build-team', version: 1, files, materialVersion };
  return JSON.stringify({ ...data, checksum: hash(JSON.stringify(data)) }, null, 2) + '\n';
}

// 清单统一用 /。逐段检查原文，不能先规范化掉 ..，也不能让其他系统写入的
// 盘符、设备名、目录分隔符或结尾空格在 Windows 上有另一种含义。
function safeFile(file) {
  return file.split('/').every(part =>
    /^[\p{L}\p{M}\p{N}_-][\p{L}\p{M}\p{N}_. -]*$/u.test(part) && !/[. ]$/.test(part) &&
    !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part));
}

function load(root) {
  const path = join(root, marker);
  const markerId = identity(path);
  if (markerId?.isFile()) {
    const raw = readFileSync(path, 'utf8');
    let parsed;
    try { parsed = JSON.parse(raw); } catch { /* 不接管损坏的安装目录 */ }
    const { files: saved, materialVersion } = parsed ?? {};
    if (saved && typeof saved === 'object' && !Array.isArray(saved) && saved['SKILL.md'] &&
        Object.values(saved).every(value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)) &&
        (materialVersion === undefined || validVersion(materialVersion)) && manifest(saved, materialVersion) === raw) {
      if (!Object.keys(saved).every(safeFile)) throw new Error('安装清单包含不安全的路径，已停止。');
      const paths = new Set([...files, ...Object.keys(saved)]);
      if (new Set([...paths].map(file => file.toUpperCase())).size !== paths.size) {
        throw new Error('安装清单里有路径只差大小写，已停止。');
      }
      return { saved, materialVersion, raw, markerId };
    }
  }
  if (!markerId) {
    // 卸载后可能只剩子目录里的原件。没有清单时只查本版已知的教材目录，根目录已查过。
    for (const dir of new Set(files.map(file => posix.dirname(file)))) {
      if (dir === '.') continue;
      const parent = join(root, dir);
      try {
        checkDirs(root, dir);
        warnBackups(parent);
      } catch {
        console.log(`提醒：无法安全检查这个位置是否有备份：${parent}`);
      }
    }
  }
  throw new Error(`已有同名目录，找不到有效的 BotSchool 安装清单。未改动：${root}\n请先核对里面的文件。要重装，请把整个 build-team 文件夹移到别处保管，再重新安装。不要删除这个文件夹或里面的备份。`);
}

function fingerprint(path, info = stat(path)) {
  if (!info) return undefined;
  if (info.isSymbolicLink()) throw new Error(`目标是链接，已停止：${path}`);
  return info.isFile() ? hash(readFileSync(path)) : '非普通文件';
}

// 只看教材所在目录的下一层，不打开备份，也不跟随链接。
function warnBackups(parent) {
  if (!stat(parent)?.isDirectory()) return;
  for (const name of readdirSync(parent)) {
    if (!/^\.botschool-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(name)) continue;
    const path = join(parent, name);
    if (stat(path)?.isDirectory()) console.log(`提醒：这个备份文件夹可能有上次留下的原件，请打开核对：${path}`);
  }
}

// 清单记录工具装的内容；expected 另记这次应当保留的个人修改，用于结束前逐项复查。
function plan({ root, check, remove, allowDowngrade }, installed) {
  const { saved = {}, materialVersion, raw } = installed ?? {};
  let version;
  if (!remove) {
    version = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8')).version;
    if (!validVersion(version)) throw new Error('教材版本号无效，请检查 package.json。');
    if (materialVersion && !allowDowngrade) {
      const current = version.split('.').map(Number);
      const previous = materialVersion.split('.').map(Number);
      const i = previous.findIndex((n, i) => n !== current[i]);
      if (i >= 0 && previous[i] > current[i]) {
        throw new Error(`已装的是 ${materialVersion}，这份教材是 ${version}。确认降级请在安装命令后加 --allow-downgrade。`);
      }
    }
  }
  const next = { ...saved };
  const expected = new Map();
  const changes = [];
  const issues = [];
  const checked = new Set([root]); // 根目录已在读取清单前检查。
  for (const file of new Set([...files, ...Object.keys(saved)])) {
    if (remove && !Object.hasOwn(saved, file)) continue;
    const obsolete = !files.includes(file);
    checkDirs(root, posix.dirname(file));
    const path = join(root, file);
    const parent = dirname(path);
    if (installed && !checked.has(parent)) {
      warnBackups(parent);
      checked.add(parent);
    }
    const original = installed && identity(path);
    const before = original && fingerprint(path, original);
    expected.set(file, before);
    const text = remove || obsolete ? undefined : material(file);
    const digest = text === undefined ? undefined : hash(text);
    // 上次在文件写完后、清单写完前中断。只补记和当前教材逐字一致的文件。
    if (before && before === digest) {
      if (check && saved[file] !== digest) issues.push(`安装清单需要更新：${file}`);
      next[file] = digest;
      continue;
    }
    if (before && before !== saved[file]) {
      const reason = obsolete ? '已修改的旧版文件' : saved[file] ? '已修改' : '非本工具安装';
      const hint = check && saved[file] ? '（如果是你自己改的，可以忽略这一项）' : '';
      issues.push(`${reason}：${file}${hint}`);
      continue;
    }
    if (remove || obsolete) {
      delete next[file];
      expected.set(file, undefined);
      if (before && check) issues.push(`多出的旧版文件：${file}`);
      else if (before) changes.push({ file, before, original });
      continue;
    }
    if (check) issues.push(`${before ? '需要更新' : '缺少文件'}：${file}`);
    else {
      changes.push({ file, before, original, text });
      next[file] = digest;
      expected.set(file, digest);
    }
  }
  const updated = remove ? undefined : manifest(next, version);
  expected.set(marker, updated && hash(updated));
  if (!check && updated !== raw) {
    changes.push({ file: marker, before: raw && hash(raw), original: installed?.markerId, text: updated });
  }
  const retired = Object.keys(saved).filter(file => !Object.hasOwn(next, file));
  return { changes, issues, retired, expected };
}

function verifyFiles(root, expected) {
  for (const [file, digest] of expected) {
    checkDirs(root, posix.dirname(file));
    if (fingerprint(join(root, file)) !== digest) throw new Error(`操作期间文件发生变化，请核对：${file}`);
  }
}

// 每次命令共用重试时限。清理出错先记下来，等最初的错误报完再告诉用户。
const cleanupNotes = new Set();
const retryLimit = 750;
let waitLeft = retryLimit, retryUntil;

function cleanup(path, action) {
  try { action(); } catch (error) {
    const hint = ['EPERM', 'EBUSY'].includes(error.code) ? '请先关闭占用它的程序。' : '';
    cleanupNotes.add(`没能清理这个位置。${hint}请核对并备份自己的文件，再移走确认不需要的临时内容：${path}`);
  }
}

function retryCleanup(action) {
  for (let delay = 20; ; delay *= 2) {
    try { return action(); } catch (error) {
      if (!['ENOTEMPTY', 'EPERM', 'EBUSY'].includes(error.code) || delay > 160 || delay > waitLeft) throw error;
      const now = performance.now();
      retryUntil ??= now + retryLimit;
      if (now + delay > retryUntil) throw error;
      waitLeft -= delay;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, delay);
      if (performance.now() >= retryUntil) throw error;
    }
  }
}

function removeEmpty(path, own, { required = false, check } = {}) {
  retryCleanup(() => {
    check?.();
    const current = identity(path);
    if (!current && !required) return;
    if (!current?.isDirectory() || !same(current, own)) throw new Error(`文件夹已被替换：${path}`);
    rmdirSync(path); // 只删空目录。即使等了一会儿，里面的新文件也绝不动。
  });
}

function unchanged(path, current) {
  const after = identity(path);
  return same(current, after) && after.size === current.size &&
    after.mtimeNs === current.mtimeNs && after.ctimeNs === current.ctimeNs;
}

// 读完后再看一次。读到的内容可能属于刚被换走的文件，也可能在读取时已被改写。
function matchesFile(path, own, digest, current = identity(path)) {
  // 链接也会被下面的普通文件检查拦住，先说明停止的原因。
  if (current?.isSymbolicLink()) throw new Error(`文件变成了链接，已停止：${path}`);
  return current?.isFile() && same(current, own) && fingerprint(path, current) === digest && unchanged(path, current);
}

function discard(path, own, digest, check) {
  retryCleanup(() => {
    check?.();
    const current = identity(path);
    if (!current) return;
    if (!matchesFile(path, own, digest, current)) throw new Error(`文件已被改动：${path}`);
    unlinkSync(path);
  });
}

// 从独占创建的句柄记下文件身份。Windows 上即使 unlink 成功，未关的句柄
// 也可能让父目录暂时删不掉，所以先关，再移走、复查和删除半截文件。
function writeNew(path, bytes, mode) {
  const fd = openSync(path, 'wx', mode);
  let own, failure, written;
  try {
    own = fstatSync(fd, { bigint: true });
    writeFileSync(fd, bytes);
  } catch (error) {
    failure = error;
    // 只有写入失败才可能留下半截文件。关掉句柄后，用户可能已把它改短。
    if (own) cleanup(path, () => { written = fstatSync(fd, { bigint: true }).size; });
  }
  try { closeSync(fd); } catch (error) {
    if (failure) cleanupNotes.add(`关闭文件时也出了错，请核对：${path}`);
    else failure = error;
  }
  if (failure) {
    cleanup(path, () => {
      const current = identity(path);
      if (!current) return;
      if (!current.isFile() || !same(current, own) || current.size !== written || written >= bytes.length) throw failure;
      const part = readFileSync(path);
      if (BigInt(part.length) !== written || !part.equals(bytes.subarray(0, part.length))) throw failure;
      apply(dirname(path), { file: basename(path), before: hash(part), original: own, partial: true });
    });
    throw failure;
  }
  return own;
}

// 只发布安装器新建的文件。放回原件不能用这里的复制方式。
function place(source, path, own, digest) {
  let placed = own;
  const changed = () => new Error(`放入文件时内容发生变化，请核对：${path}`);
  try { linkSync(source, path); } catch (error) {
    if (!['ENOTSUP', 'EOPNOTSUPP', 'EPERM', 'EXDEV', 'ENOSYS'].includes(error.code)) throw error;
    const info = identity(source);
    if (!info?.isFile() || !same(info, own)) throw changed();
    const bytes = readFileSync(source);
    if (hash(bytes) !== digest) throw changed();
    placed = writeNew(path, bytes, Number(info.mode & 0o777n));
    if (!matchesFile(source, own, digest)) throw changed();
  }
  if (!matchesFile(path, placed, digest)) throw changed();
  return placed;
}

function apply(root, { file, before, original, text, partial }, digest) {
  const dir = posix.dirname(file);
  checkDirs(root, dir);
  const path = join(root, file);
  if (!before) mkdirSync(dirname(path), { recursive: true });
  // 用同一目录下独占的临时文件夹保存原件。rename 只用来移入空位置；
  // 放回只用硬链接，原路径被重新创建时不会覆盖。
  // Windows 的 mkdtemp 对长路径有限制，改用排他创建的随机目录。
  const work = join(dirname(path), `.botschool-${randomUUID()}`);
  mkdirSync(work);
  const workId = identity(work);
  const held = join(work, basename(path));
  const temp = join(work, '.new.tmp');
  const changed = () => new Error(`操作期间文件发生变化，已停止：${path}`);
  function checkWork() {
    checkDirs(root, dir);
    if (!same(identity(work), workId)) throw changed();
  }
  // 读原件时用户也可能在原处另存。先核对原件，再核对放入的文件，
  // 最后复查原件在这两次读取期间有没有变。普通卸载没有放入的文件。
  function checkHeld(own, saved, placed, expected) {
    checkWork();
    const current = identity(held);
    if (!matchesFile(held, own, saved, current)) throw changed();
    if (placed && (!matchesFile(path, placed, expected) || !unchanged(held, current))) throw changed();
  }
  let moved = false, movedId = original, tempId, placed;
  try {
    if (text !== undefined) tempId = writeNew(temp, Buffer.from(text));
    checkWork();
    if (before) {
      if (!matchesFile(path, original, before) || stat(held)) throw changed();
      renameSync(path, held);
      moved = true;
      checkWork();
      // 编辑器可能恰好用另一个文件替换了目标。只能放回刚移走的那份。
      movedId = identity(held);
      // 普通卸载只需在删除前检查一次。更新和清理半截文件要先确认可以继续。
      if ((tempId || partial) && !matchesFile(held, original, before, movedId)) throw changed();
    }
    if (text !== undefined) {
      if (!matchesFile(temp, tempId, digest)) throw changed();
      placed = place(temp, path, tempId, digest);
    } else if (stat(path)) throw changed();
    if (moved) {
      if (partial) {
        // 半截文件已经移开，删不掉就留在这里，不能放回去挡住外层恢复原件。
        cleanup(held, () => discard(held, original, before, checkWork));
      } else {
        checkHeld(original, before, placed, digest);
        unlinkSync(held);
      }
      moved = false;
    }
  } catch (error) {
    if (moved) {
      try {
        checkWork();
        if (!same(identity(held), movedId)) {
          cleanupNotes.add(`存放原件的位置已经变了，无法放回 ${path}。请核对：${held}`);
        } else {
          const saved = fingerprint(held);
          // 编辑器可能继续写入已打开的原件，也可能在原处另存。只有硬链接能让
          // 两个名字指向同一个文件。建不了链接就保留原件，不在原处建空文件复制。
          linkSync(held, path);
          retryCleanup(() => {
            checkHeld(movedId, saved, movedId, saved);
            unlinkSync(held);
          });
          moved = false;
        }
      } catch {
        cleanupNotes.add(`无法安全放回 ${path}，没有覆盖现有文件。请核对保留的原件：${held}`);
      }
    }
    if (error.code === 'EEXIST') throw changed();
    throw error;
  } finally {
    if (tempId) cleanup(temp, () => discard(temp, tempId, digest, checkWork));
    if (!moved) cleanup(work, () => removeEmpty(work, workId, { check: () => checkDirs(root, dir) }));
  }
}

function prune(root, retired, remove) {
  const dirs = new Set(remove ? [''] : []);
  for (const file of retired) {
    for (let dir = posix.dirname(file); dir !== '.'; dir = posix.dirname(dir)) dirs.add(dir);
  }
  for (const dir of [...dirs].sort((a, b) => b.length - a.length)) {
    checkDirs(root, dir);
    const path = join(root, dir);
    try {
      const own = identity(path);
      if (own && !readdirSync(path).length) removeEmpty(path, own, { check: () => checkDirs(root, dir) });
    } catch (error) {
      if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error.code)) throw error;
    }
  }
}

// 只认本机留下的独占标记。只有进程明确不存在，且我们成功移除了它的空标记，
// 才能释放旧占位；两个重试者不能同时移除同一个带随机编号的标记。
function acquire(root) {
  const lock = join(dirname(root), '.build-team.botschool.lock');
  const host = hash(hostname()).slice(0, 16);
  const busy = new Error(`另一个安装正在进行，稍后再试。若上次被强行结束，请先确认没有安装或卸载在运行，再手动移走这个占位文件夹：${lock}`);
  const lockNote = `没能清理占位文件夹。请先确认没有安装或卸载在运行，再核对并移走它：${lock}`;
  function removeOwner(path, own, parent, required = false) {
    function check() {
      if (!same(identity(lock), parent)) throw busy;
    }
    removeEmpty(path, own, { required, check });
  }
  try {
    mkdirSync(lock);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    try {
      const previous = identity(lock);
      if (!previous?.isDirectory()) throw busy;
      const entries = readdirSync(lock);
      const match = entries[0]?.match(/^([a-f0-9]{16})-(\d+)-([a-f0-9-]{36})$/);
      if (entries.length !== 1 || !match || match[1] !== host) throw busy;
      const pid = Number(match[2]);
      if (!Number.isInteger(pid) || pid <= 0 || pid > 0x7fffffff) throw busy;
      let exited = false;
      try {
        process.kill(pid, 0); // 只询问进程是否存在，不发送信号
      } catch (err) {
        exited = err.code === 'ESRCH';
      }
      if (!exited) throw busy;
      const old = join(lock, entries[0]);
      const oldId = identity(old);
      if (!oldId?.isDirectory()) throw busy;
      // 这里的 ENOENT 不能当成功，否则两个进程都会以为自己拿到了占位。
      const leftover = `${root}.${match[3]}.tmp`;
      const hasLeftover = stat(leftover);
      removeOwner(old, oldId, previous, true);
      removeEmpty(lock, previous, { required: true });
      mkdirSync(lock);
      if (hasLeftover) console.log(`上次安装中断，临时文件夹已保留，请自行核对：${leftover}`);
    } catch (cause) {
      if (cause.code === 'ENOTEMPTY' || (cause.code === 'EEXIST' && cause.syscall === 'rmdir')) {
        cleanupNotes.add(lockNote);
        throw new Error(`上次安装留下的占位文件夹不为空，已保留里面的内容：${cause.path ?? lock}`);
      }
      if (cause === busy || ['ENOENT', 'EEXIST'].includes(cause.code)) throw busy;
      cleanupNotes.add(lockNote);
      throw cause;
    }
  }
  const id = randomUUID();
  const owner = join(lock, `${host}-${process.pid}-${id}`);
  const lockId = identity(lock);
  let ownerId;
  function release() {
    try {
      if (ownerId) removeOwner(owner, ownerId, lockId);
      removeEmpty(lock, lockId);
    } catch {
      cleanupNotes.add(lockNote);
    }
  }
  try {
    mkdirSync(owner);
    ownerId = identity(owner);
  } catch (error) {
    release();
    throw error;
  }
  return { stage: `${root}.${id}.tmp`, release };
}

function firstInstall(root, stage, changes, expected) {
  mkdirSync(stage);
  const dirs = new Map([[stage, identity(stage)]]);
  const written = new Map();
  function checkParents(path) {
    if (path === stage) return;
    const parent = dirname(path);
    checkParents(parent);
    if (!same(identity(parent), dirs.get(parent))) throw new Error(`临时文件夹已被替换：${parent}`);
  }
  let published = false;
  try {
    for (const { file, text } of changes) {
      checkDirs(stage, posix.dirname(file));
      let parent = stage;
      for (const part of file.split('/').slice(0, -1)) {
        parent = join(parent, part);
        if (!dirs.has(parent)) {
          mkdirSync(parent);
          dirs.set(parent, identity(parent));
        }
      }
      const path = join(stage, file);
      written.set(file, writeNew(path, Buffer.from(text)));
    }
    verifyFiles(stage, expected);
    if (stat(root)) throw new Error(`安装期间出现同名目录，未覆盖：${root}`);
    if (process.platform === 'win32') {
      // Windows 不允许用目录替换已有目录。
      renameSync(stage, root);
      published = true;
      return;
    }
    // POSIX rename 会替换空目录。Node 没有目录的排他改名接口，先独占建目录，
    // 再挂入备好的清单和文件，入口最后出现。中途失败可据清单补齐缺件。
    mkdirSync(root);
    const rootId = identity(root);
    const publish = file => place(join(stage, file), join(root, file), written.get(file), expected.get(file));
    try { publish(marker); } catch (error) {
      cleanup(root, () => removeEmpty(root, rootId));
      throw error;
    }
    for (const file of files) {
      checkDirs(root, posix.dirname(file));
      mkdirSync(dirname(join(root, file)), { recursive: true });
      publish(file);
    }
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error(`安装期间文件发生变化，未覆盖：${error.dest ?? error.path ?? root}`);
    throw error;
  } finally {
    if (!published) {
      // 按创建记录逐项核对，绝不遍历删除临时目录里后来出现的东西。
      for (const [file, own] of written) {
        const path = join(stage, file);
        cleanup(path, () => discard(path, own, expected.get(file), () => checkParents(path)));
      }
      for (const [path, own] of [...dirs].reverse()) {
        cleanup(path, () => removeEmpty(path, own, { check: () => checkParents(path) }));
      }
    }
  }
}

function run(opts, stage) {
  const { root, hint, check, remove, dry } = opts;
  const current = stat(root);
  if (current && !current.isDirectory()) throw new Error('目标不是普通文件夹，已停止。');
  if (!current && (check || remove)) {
    if (check) throw new Error('尚未安装 build-team。');
    return console.log('尚未安装，无需卸载。');
  }
  // 中断时清单本身也可能被移到了备份里。
  if (current) warnBackups(root);
  const installed = current ? load(root) : undefined;
  if (!remove) warnDuplicates(opts.platform, root);
  const { changes, issues, retired, expected } = plan(opts, installed);
  for (const issue of issues) console.log(check ? issue : `保留${issue}`);
  if (check) {
    if (issues.length) throw new Error(`检查未通过：${issues.length} 处差异。`);
    console.log(`检查通过：${files.length} 份教材与当前版本一致。`);
    if (hint) console.log(hint);
    return;
  }
  if (dry) {
    for (const { file, text } of changes) console.log(`${text === undefined ? '将删除' : '将写入'}：${join(root, file)}`);
    return console.log(`预览结束：${changes.length} 个文件，未做改动。`);
  }
  if (!current) {
    firstInstall(root, stage, changes, expected);
  } else {
    for (const change of changes) {
      apply(root, change, expected.get(change.file));
      if (cleanupNotes.size) return;
      if (!remove && change.text === undefined) console.log(`已清理旧版文件：${change.file}`);
    }
    prune(root, retired, remove);
  }
  if (cleanupNotes.size) return;
  verifyFiles(root, expected);
  if (remove) {
    console.log('已卸载未修改的文件。');
    if (stat(join(root, 'SKILL.md'))) console.log('保留的 SKILL.md 仍可能被平台加载。');
    if (stat(root)) console.log('目录内仍有保留内容，请自行核对后再安装。');
  } else {
    if (issues.length) return console.log('已保留上面列出的文件，请核对后再用 --check 检查。');
    console.log(changes.length ? '已安装或更新 build-team。' : '教材已是当前版本，无需写入。');
    if (hint) console.log(hint);
    console.log('下一步：确认平台能找到 build-team 后，把 BotSchool README 里的入学提示词发给你的领导 AI，告诉它 build-team 已装好。');
  }
}

function main() {
  const opts = options();
  if (opts.help) return console.log(help);
  console.log(`技能目录：${opts.root}`);
  if (opts.check || opts.dry) return run(opts);
  const parent = dirname(opts.root);
  if (opts.remove && !stat(parent)) return console.log('尚未安装，无需卸载。');
  mkdirSync(parent, { recursive: true });
  const lock = acquire(opts.root);
  try { run(opts, lock.stage); } finally { lock.release(); }
}

// 被检查脚本导入时不启动安装。npx 的入口可能是指向本文件的链接。
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) {
    if (error.code === 'ENOSPC' && error.syscall) {
      console.error('BotSchool：磁盘空间不够，请腾出空间后重试。');
    } else if (['ERR_ACCESS_DENIED', 'EACCES', 'EPERM', 'EBUSY'].includes(error.code)) {
      console.error(`BotSchool：操作失败，请先检查你有没有访问权限，再看文件或文件夹是否被其他程序占用。位置：${error.dest ?? error.path ?? error.resource ?? '当前目录'}`);
    } else {
      console.error(`BotSchool：${error.message}`);
    }
    process.exitCode = 1;
  }
  for (const note of cleanupNotes) {
    console.error(`BotSchool：${note}`);
    process.exitCode = 1;
  }
}
