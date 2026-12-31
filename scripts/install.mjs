#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const help = `用法：botschool <平台> [--dir 文件夹] [--check | --uninstall] [--dry-run]
平台：claude-code、codex、antigravity（反重力）、opencode、orca。也可用 --platform 指定。
默认安装或更新 build-team。--dir 指定存放技能的文件夹，可单独使用。
Orca 必须用 orca --dir 指定已有的 bot 家目录，工具会在里面的 skills 下安装。
--check 检查教材是否齐全且与当前版本一致。--uninstall 只删除未被修改的安装文件。
--dry-run 预览安装或卸载，不改文件。`;

const locations = new Map([
  ['claude-code', '.claude/skills'],
  ['codex', '.agents/skills'],
  ['antigravity', '.gemini/config/skills'],
  ['opencode', '.config/opencode/skills'],
]);

function options() {
  const { values, positionals, tokens } = parseArgs({
    allowPositionals: true, tokens: true,
    options: {
      platform: { type: 'string' }, dir: { type: 'string' },
      check: { type: 'boolean' }, uninstall: { type: 'boolean' },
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
  const platform = name === 'claude' ? 'claude-code' : name;
  const dir = values.dir;
  if (dir !== undefined && !dir.trim()) throw new Error('--dir 不能为空。');
  if (platform === 'orca' && !dir) throw new Error('Orca 请用 --dir 指定目标 bot 的家目录。');
  if (!locations.has(platform) && platform !== 'orca' && !(platform === undefined && dir)) {
    throw new Error(`请选择支持的平台，或只用 --dir 自行指定技能文件夹。\n${help}`);
  }
  const base = dir ? resolve(dir.replace(/^~(?=[/\\]|$)/, () => homedir())) : homedir();
  const sub = platform === 'orca' ? 'skills' : dir ? '' : locations.get(platform);
  if (platform === 'orca' && !stat(base)?.isDirectory()) throw new Error(`请指定已有的 bot 家目录：${base}`);
  checkDirs(base, sub);
  return { root: join(base, sub, 'build-team'), check: values.check, remove: values.uninstall, dry: values['dry-run'] };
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
const marker = '.botschool-install.json';
const hash = data => createHash('sha256').update(data).digest('hex');
const stat = path => lstatSync(path, { throwIfNoEntry: false });

function material(file) {
  const source = file === catalog || file === guard ? file : `build-team/${file}`;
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

function manifest(files) {
  const data = { owner: 'shiyimingcqu/botschool/build-team', version: 1, files };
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
  if (stat(path)?.isFile()) {
    const raw = readFileSync(path, 'utf8');
    let saved;
    try { saved = JSON.parse(raw)?.files; } catch { /* 不接管损坏的安装目录 */ }
    if (saved && typeof saved === 'object' && !Array.isArray(saved) && saved['SKILL.md'] &&
        Object.values(saved).every(value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)) &&
        manifest(saved) === raw) {
      if (!Object.keys(saved).every(safeFile)) throw new Error('安装清单包含不安全的路径，已停止。');
      return saved;
    }
  }
  throw new Error(`已有同名目录，找不到有效的 BotSchool 安装清单。请先核对或移走该目录，未改动：${root}`);
}

function fingerprint(path) {
  const info = stat(path);
  if (!info) return undefined;
  if (info.isSymbolicLink()) throw new Error(`目标是链接，已停止：${path}`);
  return info.isFile() ? hash(readFileSync(path)) : '非普通文件';
}

// 先检查全部目标再动手；用户改过的文件一直保留原安装摘要，不能把改动认领为新版。
function plan({ root, check, remove }, saved) {
  const next = { ...saved };
  const changes = [];
  const issues = [];
  for (const file of new Set([...files, ...Object.keys(saved)])) {
    if (remove && !Object.hasOwn(saved, file)) continue;
    const obsolete = !files.includes(file);
    checkDirs(root, posix.dirname(file));
    const path = join(root, file);
    const before = fingerprint(path);
    if (before && before !== saved[file]) {
      const reason = obsolete ? '已修改的旧版文件' : saved[file] ? '已修改' : '非本工具安装';
      issues.push(`${reason}：${file}`);
      continue;
    }
    if (remove || obsolete) {
      delete next[file];
      if (before && check) issues.push(`多出的旧版文件：${file}`);
      else if (before) changes.push({ file, before });
      continue;
    }
    const text = material(file);
    const digest = hash(text);
    if (digest === before) continue;
    if (check) issues.push(`${before ? '需要更新' : '缺少文件'}：${file}`);
    else {
      changes.push({ file, before, text });
      next[file] = digest;
    }
  }
  if (!check && (remove || manifest(next) !== manifest(saved))) {
    changes.push({
      file: marker, before: saved['SKILL.md'] ? hash(manifest(saved)) : undefined,
      text: remove ? undefined : manifest(next),
    });
  }
  const retired = Object.keys(saved).filter(file => !Object.hasOwn(next, file));
  return { changes, issues, retired };
}

function apply(root, { file, before, text }) {
  checkDirs(root, posix.dirname(file));
  const path = join(root, file);
  if (!before) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text, { flag: 'wx' });
    return;
  }
  if (fingerprint(path) !== before) throw new Error(`操作期间文件发生变化，已停止：${path}`);
  if (text === undefined) return unlinkSync(path);
  // 同目录写完再替换，避免写到一半损坏旧文件或改到硬链接的另一端。
  const temp = `${path}.${randomUUID()}.tmp`;
  writeFileSync(temp, text, { flag: 'wx' });
  try { renameSync(temp, path); } catch (error) {
    unlinkSync(temp);
    throw error;
  }
}

function prune(root, retired, remove) {
  const dirs = new Set(remove ? [''] : []);
  for (const file of retired) {
    for (let dir = posix.dirname(file); dir !== '.'; dir = posix.dirname(dir)) dirs.add(dir);
  }
  for (const dir of [...dirs].sort((a, b) => b.length - a.length)) {
    checkDirs(root, dir);
    try { rmdirSync(join(root, dir)); } catch (error) {
      if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error.code)) throw error;
    }
  }
}

function main() {
  const opts = options();
  if (opts.help) return console.log(help);
  const { root, check, remove, dry } = opts;
  console.log(`技能目录：${root}`);
  const current = stat(root);
  if (current && !current.isDirectory()) throw new Error('目标不是普通文件夹，已停止。');
  if (!current && (check || remove)) {
    if (check) throw new Error('尚未安装 build-team。');
    return console.log('尚未安装，无需卸载。');
  }
  const saved = current ? load(root) : {};
  const { changes, issues, retired } = plan(opts, saved);
  for (const issue of issues) console.log(check ? issue : `保留${issue}`);
  if (check) {
    if (issues.length) throw new Error(`检查未通过：${issues.length} 处差异。`);
    return console.log(`检查通过：${files.length} 份教材与当前版本一致。`);
  }
  if (dry) {
    for (const { file, text } of changes) console.log(`${text === undefined ? '将删除' : '将写入'}：${join(root, file)}`);
    return console.log(`预览结束：${changes.length} 个文件，未做改动。`);
  }
  if (!current) {
    mkdirSync(dirname(root), { recursive: true });
    mkdirSync(root); // 不接管检查后才出现的同名目录
  }
  for (const change of changes) {
    apply(root, change);
    if (!remove && change.text === undefined) console.log(`已清理旧版文件：${change.file}`);
  }
  prune(root, retired, remove);
  if (remove) {
    console.log('已卸载未修改的文件。');
    if (stat(join(root, 'SKILL.md'))) console.log('保留的 SKILL.md 仍可能被平台加载。');
    if (stat(root)) console.log('目录内仍有保留内容，请自行核对后再安装。');
  } else {
    if (issues.length) return console.log('已保留上面列出的文件，请核对后再用 --check 检查。');
    console.log(changes.length ? '已安装或更新 build-team。' : '教材已是当前版本，无需写入。');
    console.log('下一步：把 BotSchool README 里的入学提示词发给你的领导 AI，告诉它 build-team 已装好。');
  }
}

try { main(); } catch (error) {
  console.error(`BotSchool：${error.message}`);
  process.exitCode = 1;
}
