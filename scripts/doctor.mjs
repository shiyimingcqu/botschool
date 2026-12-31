#!/usr/bin/env node
// node scripts/doctor.mjs [--json] [--orca-dir <指定助手的家目录>]
import { spawn } from 'node:child_process';
import {
  accessSync, closeSync, constants, lstatSync, mkdtempSync, openSync, readSync,
  realpathSync, rmSync, statSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, delimiter, dirname, extname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import util from 'node:util';

const windows = process.platform === 'win32';
const linux = process.platform === 'linux';
const timeout = 3000;
const updateNode = '先把 Node.js 更新到 20 或更新版本，再运行这次检查：https://nodejs.org/en/download';
const skillUrl = 'https://github.com/shiyimingcqu/botschool#可选自己先装好建队技能';

// 命令名和下载页见 platforms/，尤其是 orca-setup.md 和 opencode.md。
// 版本参数另见 antigravity.google/docs/cli/reference/、opencode.ai/docs/troubleshooting。
const toolSpecs = [
  ['node', 'Node.js', ['node'], 'https://nodejs.org/en/download'],
  ['git', 'Git', ['git'], 'https://git-scm.com/downloads'],
  ['claude-code', 'Claude Code', ['claude'], 'https://code.claude.com/docs/en/quickstart'],
  ['codex', 'Codex', ['codex'], 'https://learn.chatgpt.com/docs/codex/cli'],
  ['antigravity', '反重力', ['agy'], 'https://antigravity.google/docs/install?tab=cli'],
  ['opencode', 'OpenCode', ['opencode', 'opencode2'], 'https://opencode.ai/docs/'],
  ['openclaw', 'OpenClaw', ['openclaw'], 'https://docs.openclaw.ai/install'],
  ['workbuddy', 'WorkBuddy', [], 'https://www.workbuddy.cn/'],
  ['cursor', 'Cursor', [], 'https://cursor.com/download'],
  ['gemini-cli', 'Gemini CLI', ['gemini'], 'https://geminicli.com/docs/get-started/installation/'],
  ['copilot-cli', 'GitHub Copilot CLI', ['copilot'], 'https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli'],
  // Linux 上的 orca 是另一个软件（读屏器）。
  ['orca', 'Orca', [linux ? 'orca-ide' : 'orca'], 'https://orca.dev/download'],
];

// 只查终端搜索路径里的固定名称。即便是 --version 也会执行程序本身。
const localPath = dir => isAbsolute(dir) && (!windows || /^[a-z]:[\\/]/i.test(dir));
function inside(base, path) {
  const part = relative(base, path);
  return !isAbsolute(part) && part !== '..' && !part.startsWith(`..${sep}`);
}

function commandPath() {
  const cwd = realpathSync.native(process.cwd());
  // 在家目录或盘根目录打开终端时，下面可能有正常安装的命令。
  const project = relative(cwd, homedir()) !== '' && cwd !== parse(cwd).root;
  const unsafe = path => !localPath(path) || relative(cwd, path) === '' ||
    (project && inside(cwd, path)) || /[\\/]node_modules[\\/]\.bin(?:[\\/]|$)/i.test(path);
  const dirs = new Set();
  let restricted = false;
  for (const entry of (process.env.PATH || '').split(delimiter)) {
    const dir = windows ? entry.replace(/^"(.*)"$/, '$1') : entry;
    if (unsafe(dir)) continue;
    try {
      // 目录联接也可能指回项目。子进程找 node 等命令时也只用这份清单。
      const target = realpathSync.native(dir);
      if (!unsafe(target)) dirs.add(dir);
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') restricted = true;
    }
  }
  return { dirs: [...dirs], unsafe, restricted };
}

function findCommand(names, { dirs, unsafe, restricted }) {
  let uncertain = restricted;
  for (const command of names) {
    for (const dir of dirs) {
      for (const ext of windows ? ['.exe', '.cmd', '.bat'] : ['']) {
        const file = join(dir, command + ext);
        try {
          if (!statSync(file, { throwIfNoEntry: false })?.isFile()) continue;
          if (unsafe(realpathSync.native(file))) continue;
          try { accessSync(file, constants.X_OK); } catch {
            return { command, found: true, status: 'error' };
          }
          return { command, file };
        } catch {
          uncertain = true;
        }
      }
    }
  }
  return { command: names[0], found: uncertain ? null : false, status: uncertain ? 'unknown' : 'missing' };
}

// 桌面程序可能也叫 Orca.exe。windowsHide 只能隐藏控制台，先看 PE 头里的子系统。
function windowsSubsystem(file) {
  const fd = openSync(file, 'r');
  try {
    const header = Buffer.alloc(96);
    if (readSync(fd, header, 0, 64, 0) !== 64 || header.readUInt16LE() !== 0x5a4d) return null;
    const offset = header.readUInt32LE(60);
    if (readSync(fd, header, 0, 96, offset) !== 96 || header.readUInt32LE() !== 0x4550) return null;
    return header.readUInt16LE(24 + 68);
  } finally {
    closeSync(fd);
  }
}

// 只查已知的安装文件，不遍历目录。拒绝链接、管道和过大的清单。
function installedPath(root, sub, type = 'file') {
  let file = root;
  const parts = sub.split('/');
  for (const part of ['', ...parts.slice(0, -1)]) {
    file = join(file, part);
    if (!lstatSync(file, { throwIfNoEntry: false })?.isDirectory()) return null;
  }
  file = join(file, parts.at(-1));
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (type === 'directory') return stat?.isDirectory() ? file : null;
  if (!stat?.isFile() || !stat.size) return null;
  if (type === 'file') return file;
  if (stat.size > 128 * 1024) return null;
  const fd = openSync(file, 'r');
  try {
    const data = Buffer.alloc(stat.size);
    return readSync(fd, data, 0, data.length, 0) === data.length ? data.toString('utf8') : null;
  } finally {
    closeSync(fd);
  }
}

// OpenClaw 可能在打印版本前补做安装，Gemini CLI 则会先清理文件。
// 只认命令实际指向的包，不能靠同名程序、一个版本号或残留的技能目录认定装好了。
const packages = {
  openclaw: 'openclaw',
  'gemini-cli': '@google/gemini-cli',
  'copilot-cli': '@github/copilot',
};

function npmTool(id, command, file, search) {
  const name = packages[id];
  const target = realpathSync.native(file);
  const modules = `${sep}node_modules${sep}`;
  // npm 在 Windows 放 .cmd 包装脚本，在 macOS/Linux 放指向入口文件的链接。
  if (windows && extname(target).toLowerCase() !== '.cmd') return null;
  // Homebrew 的 gemini-cli 和 openclaw-cli 将 libexec/bin 暴露到 PATH。
  // 普通链接会解析到包入口；保留包装脚本时还要核对同一个版本目录里的包。
  const formula = { 'gemini-cli': 'gemini-cli', openclaw: 'openclaw-cli' }[id];
  const keg = resolve(dirname(target), '../..');
  const brew = !windows && formula && target.endsWith(`/libexec/bin/${command}`) &&
    basename(dirname(keg)) === formula && basename(dirname(dirname(keg))) === 'Cellar';
  const at = target.lastIndexOf(modules);
  if (!windows && !brew && at < 0) return null;
  const root = windows ? dirname(target) : brew ? resolve(dirname(target), '../lib') : target.slice(0, at) || sep;
  const folder = `node_modules/${name}`;
  if (!windows && !brew && !inside(join(root, folder), target)) return null;
  const pkg = JSON.parse(installedPath(root, `${folder}/package.json`, 'text'));
  if (pkg?.name !== name || typeof pkg.version !== 'string') return null;
  const entry = pkg.bin?.[command];
  if (typeof entry !== 'string' || !/^(?:[\w-]+\/)*[\w.-]+\.(?:m?js|cjs)$/.test(entry)) return null;
  const script = installedPath(root, `${folder}/${entry}`);
  if (!script || search.unsafe(script)) return null;
  if (windows) {
    const shim = installedPath(root, basename(target), 'text');
    const path = `${folder}/${entry}`.replaceAll('/', '\\');
    if (!shim || !['%dp0%\\', '%~dp0\\'].some(prefix => shim.includes(`"${prefix}${path}" %*`))) return null;
  } else if (!brew && script !== target) return null;
  // 只输出数字。预览版可能带有构建号、提交信息等，不复述。
  const version = /^(\d{1,6}\.\d{1,6}\.\d{1,6})(?:[-+][a-z\d.-]+)?$/i.exec(pkg.version)?.[1];
  if (!version) return null;
  return { version, script, entry };
}

// https://cursor.com/install 和 https://cursor.com/install?win32=true
// agent 也可能属于别的软件，只核对 Cursor 自己的安装目录，绝不调用这两个入口。
function cursorCli(search) {
  if (windows) {
    const local = process.env.LOCALAPPDATA;
    if (!local || search.unsafe(local)) return false;
    const root = join(local, 'cursor-agent');
    return installedPath(root, 'versions', 'directory') && ['exe', 'cmd'].some(ext =>
      installedPath(root, `cursor-agent.${ext}`) && installedPath(root, `agent.${ext}`));
  }
  const local = join(homedir(), '.local');
  const launcher = join(local, 'bin/cursor-agent');
  if (search.unsafe(launcher) || !lstatSync(launcher, { throwIfNoEntry: false })?.isSymbolicLink()) return false;
  const target = realpathSync.native(launcher);
  const versions = join(realpathSync.native(local), 'share/cursor-agent/versions');
  return !search.unsafe(target) && basename(target) === 'cursor-agent' &&
    dirname(dirname(target)) === versions && statSync(target).isFile();
}

// WorkBuddy 和 Cursor 的桌面入口即使传 --version 也不启动。只看安装目录和配套文件。
// https://www.codebuddy.cn/docs/enterprise/215235195211599872
// https://cursor.com/docs/enterprise/endpoint-security
function checkDesktop(id, base, search) {
  const cursor = id === 'cursor';
  const command = findCommand(cursor ? ['cursor', 'cursor-agent'] : [id], search);
  const roots = new Set();
  let uncertain = command.status !== 'missing';
  if (windows) {
    const local = process.env.LOCALAPPDATA;
    if (local) roots.add(join(local, 'Programs', base.name));
    if (cursor && process.env.ProgramFiles) roots.add(join(process.env.ProgramFiles, 'cursor'));
  } else if (process.platform === 'darwin') {
    for (const dir of ['/Applications', join(homedir(), 'Applications')]) {
      roots.add(join(dir, `${base.name}.app`));
      if (cursor) roots.add(join(dir, 'Grok Build.app'));
    }
  } else if (linux && !cursor) roots.add('/opt/apps/workbuddy');

  if (command.file && process.platform !== 'darwin') {
    // Linux 包通常在 PATH 里放指向安装目录的链接；也允许用户自行选择安装位置。
    const dir = dirname(realpathSync.native(command.file));
    const root = basename(dir) === 'bin' ? dirname(dir) : dir;
    if (basename(root).toLowerCase() === id) roots.add(root);
  }
  for (const root of roots) {
    if (search.unsafe(root)) continue;
    try {
      const info = lstatSync(root, { throwIfNoEntry: false });
      if (!info) continue;
      uncertain = true;
      if (!info.isDirectory() || search.unsafe(realpathSync.native(root))) continue;
      if (process.platform === 'darwin') {
        const exe = installedPath(root, `Contents/MacOS/${base.name}`);
        if (!exe || !installedPath(root, 'Contents/Info.plist') || !installedPath(root, 'Contents/Resources', 'directory')) continue;
        accessSync(exe, constants.X_OK);
      } else {
        const exe = installedPath(root, windows ? `${base.name}.exe` : id);
        if (!exe || !installedPath(root, cursor ? 'resources/app' : 'resources', 'directory')) continue;
        if (windows && windowsSubsystem(exe) !== 2) continue;
        accessSync(exe, constants.X_OK);
      }
      return { ...base, found: true, status: 'ok' };
    } catch { uncertain = true; }
  }
  if (cursor && cursorCli(search)) {
    return { ...base, command: 'cursor-agent', found: true, status: 'ok', source: 'launcher' };
  }
  if (command.file) return { ...base, status: 'unverified' };
  return { ...base, found: uncertain ? null : false, status: uncertain ? 'unknown' : 'missing' };
}

// 同一个窗口里可能还会打印别的工具的版本、使用者名字和路径。只认对应的版本行。
const prefixes = {
  git: /^git\s+/i,
  'claude-code': /^claude(?: code)?\s+/i,
  codex: /^codex(?:-cli)?\s+/i,
  antigravity: /^(?:agy|(?:google )?antigravity(?: cli)?)\s+/i,
  opencode: /^opencode2?\s+/i,
  orca: /^orca(?:-ide| cli)?\s+/i,
};

function versionOf(id, text) {
  if (id === 'copilot-cli') {
    const line = util.stripVTControlCharacters(text).trim();
    return /^(?:GitHub Copilot CLI[ \t]+)?v?(\d{1,6}\.\d{1,6}\.\d{1,6})$/i.exec(line)?.[1] ?? null;
  }
  const versions = new Set();
  for (const line of util.stripVTControlCharacters(text).split(/[\r\n]/)) {
    const value = line.trim().replace(prefixes[id], '').replace(/^version[: ]+\s*/i, '');
    // 核对整行，避免把邮箱加号前的数字或日志开头的数字当成版本。括号说明和构建信息不输出。
    const match = value.match(/^v?(\d{1,6}\.\d{1,6}\.\d{1,6}(?:\.windows\.\d{1,6}|-(?:alpha|beta|rc|dev|nightly)(?:\.?\d{1,8})?)?)(?:\+[a-z\d.-]+)?(?:\s+\([^()]*\))?$/i);
    if (match) versions.add(match[1]);
  }
  return versions.size === 1 ? [...versions][0] : null;
}

// 包装脚本可能还有子进程占着管道和工作目录。只结束本次启动的进程树。
async function stopCommand(child, env) {
  if (!windows) {
    try { process.kill(-child.pid, 'SIGKILL'); } catch { /* 已退出 */ }
  } else if (child.exitCode === null) {
    // Windows 要等系统处理完整棵进程树，期间其他检查也能正常退出。
    const system = join(env.SystemRoot, 'System32');
    await new Promise(resolve => {
      const kill = spawn(join(system, 'taskkill.exe'), ['/pid', String(child.pid), '/t', '/f'], {
        cwd: system, env: { ...env, PATH: system }, stdio: 'ignore', windowsHide: true, timeout: 4000,
      });
      kill.once('error', resolve);
      kill.once('close', resolve);
    }).catch(() => {}); // 系统不允许启动 taskkill 时，仍尝试关闭直接子进程。
  }
  if (child.exitCode === null && child.signalCode === null) {
    try { child.kill('SIGKILL'); } catch { /* 仍要断开管道，避免无限等待 */ }
  }
  child.stdout.destroy();
  child.stderr.destroy();
  child.unref();
}

// 子进程不继承账号、密钥、启动脚本或项目配置。只查版本，不给键盘输入。
function runVersion(id, file, temp, dirs) {
  const env = {
    PATH: dirs.join(delimiter), HOME: temp, USERPROFILE: temp, APPDATA: temp, LOCALAPPDATA: temp,
    XDG_CONFIG_HOME: temp, XDG_DATA_HOME: temp, XDG_CACHE_HOME: temp, TEMP: temp, TMP: temp, TMPDIR: temp,
    CI: '1', NO_COLOR: '1', DO_NOT_TRACK: '1', GIT_TERMINAL_PROMPT: '0', npm_config_offline: 'true',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1',
    OPENCODE_DISABLE_AUTOUPDATE: '1', OPENCODE_DISABLE_MODELS_FETCH: '1',
    // Node 即使收到自定义 env 也会自动传递覆盖率目录。明确关闭以免写回用户目录。
    NODE_V8_COVERAGE: '',
  };
  let program = file;
  let args = ['--version'];
  if (id === 'copilot-cli') {
    // GitHub Copilot CLI 1.0.3 起支持直接查询二进制版本，不进入会话。
    // https://github.com/github/copilot-cli/blob/main/changelog.md#103---2026-03-09
    env.COPILOT_AUTO_UPDATE = 'false';
    env.COPILOT_HOME = env.COPILOT_CACHE_HOME = temp;
    program = process.execPath;
    args = [file, '--binary-version'];
  }
  const batch = windows && /\.(cmd|bat)$/i.test(file);
  if (windows) {
    // Windows 启动子进程时会从父进程补上省略的这些变量。
    env.USERNAME = env.USERDOMAIN = env.LOGONSERVER = '';
    env.HOMEDRIVE = temp.slice(0, 2);
    env.HOMEPATH = temp.slice(2);
    env.SystemRoot = env.WINDIR = process.env.SystemRoot;
    env.ComSpec = join(env.SystemRoot, 'System32', 'cmd.exe');
    if (batch) {
      // npm 的 .cmd 入口需要 cmd。路径用带引号的环境变量传递，关闭自动运行和延迟展开。
      env.BOTSCHOOL_CLI = file;
      program = env.ComSpec;
      args = ['/d', '/v:off', '/s', '/c', '""%BOTSCHOOL_CLI%" --version"'];
    }
  }
  return new Promise(resolve => {
    const child = spawn(program, args, {
      cwd: temp, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
      windowsVerbatimArguments: batch, detached: !windows,
    });
    let stdout = '', stderr = '', done = false, overflow = false;
    const timer = setTimeout(() => finish(overflow ? 'overflow' : 'timeout', true), timeout);
    async function finish(status, stop = false) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (stop && child.pid) await stopCommand(child, env);
      const version = status === 'ok' ? versionOf(id, `${stdout}\n${stderr}`) : null;
      resolve({ status: status === 'ok' && !version ? 'unrecognized' : status, version });
    }
    for (const pipe of [child.stdout, child.stderr]) {
      pipe.on('error', () => finish('error', true));
      pipe.setEncoding('utf8').on('data', chunk => {
        if (done || overflow) return;
        if (stdout.length + stderr.length + chunk.length > 16384) {
          overflow = true;
          return;
        }
        if (pipe === child.stdout) stdout += chunk;
        else stderr += chunk;
      });
    }
    child.on('error', () => finish('error'));
    child.on('close', code => finish(overflow ? 'overflow' : code === 0 ? 'ok' : 'error'));
  });
}

async function checkTool([id, name, names, installUrl], search) {
  const base = { name, command: names[0] ?? null, installUrl, found: null, version: null };
  if (id === 'node') {
    const version = process.versions.node;
    return { ...base, found: true, status: parseInt(version) < 20 ? 'too_old' : 'ok', version };
  }
  try {
    if (!names.length) return checkDesktop(id, base, search);
    const { file, command, found, status } = findCommand(names, search);
    if (id === 'openclaw' && process.platform === 'darwin') {
      // brew install --cask openclaw 安装的是 OpenClaw.app，不一定有命令。
      const desktop = checkDesktop(id, { ...base, command: null }, search);
      if (desktop.found || (!file && desktop.status === 'unknown')) return desktop;
    }
    if (packages[id] && !file && found) return { ...base, status: 'unverified' };
    if (!file) return { ...base, command, found, status };
    base.command = command;
    let program = file;
    if (packages[id]) {
      // WinGet 的便携包目录名为「包 ID_源 ID」。只看实际目标是控制台程序的官方包，不启动它。
      if (id === 'copilot-cli' && windows) {
        const target = realpathSync.native(file);
        if (/^GitHub\.Copilot_Microsoft\.Winget\.Source_8wekyb3d8bbwe$/i.test(basename(dirname(target))) &&
            /^copilot\.exe$/i.test(basename(target)) && windowsSubsystem(target) === 3) {
          return { ...base, status: 'ok', found: true, source: 'launcher' };
        }
      }
      // Homebrew 的 copilot-cli 把独立程序链接到 Caskroom 中的版本目录。
      if (id === 'copilot-cli' && !windows) {
        const target = realpathSync.native(file);
        const cask = /\/Caskroom\/copilot-cli\/(\d{1,6}\.\d{1,6}\.\d{1,6})\/copilot$/.exec(target);
        if (cask) return { ...base, status: 'ok', found: true, version: cask[1], source: 'package' };
      }
      const pkg = npmTool(id, command, file, search);
      if (!pkg) return { ...base, status: 'unverified' };
      const [major, minor, patch] = pkg.version.split('.').map(Number);
      if (id !== 'copilot-cli' || pkg.entry !== 'npm-loader.js' || major < 1 ||
          (major === 1 && minor === 0 && patch < 3)) {
        return { ...base, status: 'ok', found: true, version: pkg.version, source: 'package' };
      }
      // 只将已核对过的 npm 入口交给当前 Node.js，不执行 PATH 里的包装脚本。
      program = pkg.script;
    }
    if (!localPath(tmpdir())) return { ...base, status: 'unknown' };
    if (windows && extname(file) === '.exe') {
      const subsystem = windowsSubsystem(file);
      if (subsystem === null) return { ...base, found: true, status: 'error' };
      if (subsystem !== 3) return { ...base, status: 'unknown' };
    }
    // macOS 没装开发工具时，系统自带的 Git 占位程序可能弹出安装窗口。
    if (id === 'git' && process.platform === 'darwin' && realpathSync(file) === '/usr/bin/git' &&
        !statSync('/Library/Developer/CommandLineTools/usr/bin/git', { throwIfNoEntry: false })?.isFile()) {
      return { ...base, status: 'unknown' };
    }
    const temp = mkdtempSync(join(tmpdir(), 'botschool-doctor-'));
    try {
      return { ...base, found: true, ...await runVersion(id, program, temp, search.dirs) };
    } catch {
      // 系统也可能在 spawn 返回子进程之前直接拒绝启动。
      return { ...base, found: true, status: 'error' };
    } finally {
      rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 80 });
    }
  } catch {
    return { ...base, status: 'unknown' };
  }
}

// 对照 platforms/ 的技能目录和 install.mjs 的教材清单。只看文件是否齐全，
// 不打开文件、不扫描目录，不沿链接去别处查找。内容一致性由安装工具 --check 核对。
const core = ['SKILL.md', 'models.md', 'roles.md', '踩坑经验.md',
  ...['interface-check', 'release-check', 'risk-review', 'run-approved', 'small-task', 'verify-numbers']
    .map(role => `role-skills/${role}/SKILL.md`)];

function checkLocation(base, folder, anchor = base) {
  try {
    if (!localPath(base) || !lstatSync(anchor).isDirectory()) return 'unknown';
    // 指定的助手目录可能在联接下面。逐段检查，不让 lstat 跟随中间的链接。
    let root = anchor;
    for (const part of relative(anchor, base).split(sep).filter(Boolean)) {
      root = join(root, part);
      if (!lstatSync(root).isDirectory()) return 'unknown';
    }
    for (const part of [...folder.split('/'), 'build-team']) {
      root = join(root, part);
      const stat = lstatSync(root, { throwIfNoEntry: false });
      if (!stat) return 'missing';
      if (!stat.isDirectory()) return 'unknown';
    }
    function present(name) {
      let path = root, info;
      for (const part of name.split('/')) {
        path = join(path, part);
        info = lstatSync(path, { throwIfNoEntry: false });
        if (!info) return false;
        if (info.isSymbolicLink()) throw new Error();
      }
      if (!info.isFile() || !info.size) return false;
      accessSync(path, constants.R_OK);
      return true;
    }
    if (!core.every(present)) return 'incomplete';
    if (!present('.botschool-install.json')) return 'manual';
    return ['skills-catalog/README.md', 'tools/session-guard/README.md'].every(present) ? 'installed' : 'incomplete';
  } catch {
    return 'unknown';
  }
}

function checkSkills(orcaDir) {
  const project = process.cwd(), home = homedir();
  const locations = {
    'claude-code': [['.claude'], ['.claude']],
    codex: [['.agents'], ['.agents']],
    antigravity: [['.agents'], ['.gemini/config', '.agents']],
    opencode: [['.opencode', '.agents', '.claude'], ['.config/opencode', '.agents', '.claude']],
    // OpenClaw 的工作区不一定是当前终端目录。只检查默认工作区和个人目录。
    openclaw: [[], ['.openclaw/workspace', '.openclaw/workspace/.agents', '.agents', '.openclaw']],
    workbuddy: [['.codebuddy'], ['.workbuddy']],
    cursor: [['.cursor', '.agents'], ['.cursor', '.agents']],
    'gemini-cli': [['.agents', '.gemini'], ['.agents', '.gemini']],
    'copilot-cli': [['.github', '.claude', '.agents'], ['.copilot', '.agents']],
  };
  function check(id, [local, personal]) {
    if (id === 'openclaw' && process.env.OPENCLAW_STATE_DIR &&
        relative(resolve(process.env.OPENCLAW_STATE_DIR), join(home, '.openclaw'))) return { status: 'unknown' };
    for (const [scope, base, dirs] of [['project', project, local], ['user', home, personal]]) {
      let match;
      for (const dir of dirs) {
        const status = checkLocation(base, `${dir}/skills`);
        if (status === 'missing') continue;
        if (status === 'unknown') return { scope, status };
        // Cursor 和 Copilot CLI 没有说明同一级有两份时先用哪份。
        if (match) return { scope, status: 'duplicate' };
        match = { scope, status };
        if (id !== 'cursor' && id !== 'copilot-cli') break;
      }
      if (match) return match;
    }
    return { status: 'missing' };
  }
  const results = Object.fromEntries(Object.entries(locations).map(([id, dirs]) => [id, check(id, dirs)]));
  results.orca = { status: 'unspecified' };
  if (orcaDir) {
    const dir = resolve(orcaDir.replace(/^~(?=[/\\]|$)/, () => home));
    const anchor = [home, project].find(base => inside(base, dir)) ?? parse(dir).root;
    results.orca = { scope: 'orca', status: checkLocation(dir, 'skills', anchor) };
  }
  return results;
}

const starts = {
  openclaw: '在 OpenClaw 的聊天窗口里',
  workbuddy: '在 WorkBuddy 里点「新建任务」',
  cursor: '在 Cursor 里打开 Agent 聊天框',
  'gemini-cli': '在终端输入 gemini 打开 Gemini CLI',
  'copilot-cli': '在终端输入 copilot 打开 GitHub Copilot CLI',
};

function recommend(tools, skills) {
  if (tools.node.status === 'too_old') return updateNode;
  const ai = ['claude-code', 'codex', 'antigravity', 'opencode', ...Object.keys(starts)];
  const ready = ai.filter(id => tools[id].status === 'ok');
  if (!ready.length) {
    const unsure = ai.find(id => tools[id].status !== 'missing');
    const taught = ai.filter(id => skills[id].status === 'installed');
    if (taught.length === 1 && starts[taught[0]]) {
      const name = tools[taught[0]].name;
      return `找到了 ${name} 的 build-team 教材。如果能打开 ${name}，就把 BotSchool 首页的入学提示词发给它。`;
    }
    if (!unsure) return `选一个能聊天的 AI，直接发 BotSchool 首页的入学提示词。一个都没装的话，可以先装 WorkBuddy：${tools.workbuddy.installUrl}`;
    const { name, command, status } = tools[unsure];
    if (starts[unsure]) {
      return `没法自动检查 ${name} 是否可用。如果你已经能在里面聊天，就把 BotSchool 首页的入学提示词发给它。`;
    }
    if (status === 'error' || status === 'unrecognized') {
      return `重新打开终端，输入 ${command} --version，看能否显示版本号。如果还不行，按 ${name} 的官网说明核对安装位置，先别重装。`;
    }
    return `请按 ${name} 的官网说明核对命令行的安装位置，先别重装。`;
  }
  if (tools.orca.status === 'ok') {
    const start = '推荐在 Orca 里用，功能最全。打开 Orca，点左侧的 Bots（助手）。';
    if (skills.orca.status === 'unspecified') {
      return start + '把 BotSchool 首页的入学提示词发给已有的领队。还没有领队，就点「+」→「New bot（新建助手）」先建一个。';
    }
    const send = '把 BotSchool 首页的入学提示词发给你指定的助手';
    if (skills.orca.status === 'installed') return start + send + '，告诉它已装好 build-team。';
    if (skills.orca.status === 'incomplete') return start + '请指定的助手核对 build-team 缺了哪些文件，先别覆盖。';
    return start + (skills.orca.status === 'missing' ? '不用先装技能，直接' : '') + send + '。';
  }
  const id = ready.find(id => skills[id].status === 'installed') || ready[0];
  const name = tools[id].name;
  if (skills[id].status === 'incomplete') return `请 ${name} 帮你核对已有的 build-team 缺了哪些文件，先别覆盖。`;
  if (skills[id].status === 'duplicate') return `请 ${name} 帮你核对正在用哪一份 build-team，先别覆盖。`;
  const direct = skills[id].status === 'missing' ? '不用先装技能，直接' : '';
  if (starts[id]) {
    const start = tools[id].command === 'cursor-agent' ? '在 Cursor 的命令行对话里' : starts[id];
    return `${start}，${direct}把 BotSchool 首页的入学提示词发给它${skills[id].status === 'installed' ? '，告诉它已装好 build-team' : ''}。`;
  }
  return `${direct}把 BotSchool 首页的入学提示词发给 ${name}${skills[id].status === 'installed' ? '，告诉它已装好 build-team' : ''}。Orca 可选，想让助手长期在岗时再用。`;
}

const reasons = { timeout: `等了 ${timeout / 1000} 秒还没返回`, error: '打不开或命令报错了', unrecognized: '没认出版本号',
  overflow: '返回的文字太多', unknown: '没法自动检查', unverified: '找到了同名命令，没法确认是不是它' };
const skillLabels = { installed: '教材齐全', manual: '有教材，没找到安装记录', duplicate: '有多份，需确认用哪份',
  missing: '没找到教材', incomplete: '教材不齐', unknown: '没法判断', unspecified: '要指定助手才能查' };

function print({ tools, buildTeam, nextStep }) {
  console.log('BotSchool 电脑检查（不查登录，不打开桌面程序）');
  const missing = [];
  for (const { name, command, status, version, found, source } of Object.values(tools)) {
    if (status === 'missing') {
      missing.push(name);
      continue;
    }
    let text;
    if (status === 'ok' && !command) text = '已找到桌面版（未启动）';
    else if (status === 'ok' && source === 'launcher') text = '已找到命令行版（未启动）';
    else if (status === 'ok' && source === 'package') text = `已找到安装文件，版本 ${version}（未启动）`;
    else if (status === 'ok') text = `已找到 ${version}`;
    else if (status === 'too_old') text = `已找到 ${version}，版本太旧，需要 20 或更新版本`;
    else text = `${found ? '已找到命令，' : ''}${reasons[status]}`;
    console.log(`  ${name}：${text}`);
  }
  if (missing.length) {
    const rest = missing.length > 6 ? `\n  ${missing.splice(6).join('、')}` : '';
    console.log(`没找到（不用的不用管）：${missing.join('、')}${rest}`);
  }
  const groups = new Map();
  for (const [id, { status }] of Object.entries(buildTeam)) {
    if (!tools[id].found) continue;
    if (!groups.has(status)) groups.set(status, []);
    groups.get(status).push(tools[id].name);
  }
  console.log();
  if (!groups.size) console.log('建队技能 build-team：还没有可检查的平台。');
  else if ([...groups.keys()].every(status => status === 'missing' || status === 'unspecified')) {
    const summary = [];
    if (groups.has('missing')) summary.push('还没找到教材');
    if (groups.has('unspecified')) summary.push('Orca 要指定助手才能查');
    console.log(`建队技能 build-team：${summary.join('；')}。`);
  }
  else {
    console.log('建队技能 build-team');
    for (const [status, names] of groups) console.log(`  ${names.join('、')}：${skillLabels[status]}`);
  }
  console.log(`\n下一步：${nextStep}`);
}

async function main() {
  // 旧版 Node.js 没有 parseArgs；按名字导入会在这里运行前就打印带路径的错误。
  if (!util.parseArgs) return fail(updateNode);
  // Node 的子进程调试日志会绕过报告，直接将路径和启动参数写到标准错误。
  if (util.debuglog('child_process').enabled) return fail('请先关闭 Node.js 的子进程调试日志（NODE_DEBUG），再运行检查，以免显示私人路径。');
  let values;
  try {
    ({ values } = util.parseArgs({ options: { json: { type: 'boolean' }, 'orca-dir': { type: 'string' } } }));
    if (values['orca-dir'] !== undefined && !values['orca-dir'].trim()) throw new Error();
  } catch {
    return fail('没能完成检查。用法：node scripts/doctor.mjs [--json] [--orca-dir 助手的家目录]');
  }
  const buildTeam = checkSkills(values['orca-dir']);
  const search = commandPath();
  const results = Object.fromEntries(await Promise.all(toolSpecs.map(async spec => [spec[0], await checkTool(spec, search)])));
  const report = { tools: results, buildTeam, skillUrl, nextStep: recommend(results, buildTeam) };
  if (values.json) console.log(JSON.stringify(report, null, 2));
  else print(report);
}

function fail(error) {
  if (process.argv.includes('--json')) console.log(JSON.stringify({ error }));
  else console.error(error);
  process.exitCode = 1;
}

// 接收报告的程序可能提前关闭管道，避免 Node 打印包含本机路径的错误堆栈。
for (const output of [process.stdout, process.stderr]) output.on('error', () => { process.exitCode = 1; });
main().catch(() => fail('没能完成检查。请确认当前文件夹可以打开，再运行检查。'));
