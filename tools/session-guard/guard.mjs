// Node 24。只检查用户指定的文件或目录，不查找配置或会话库。
import { lstatSync, readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep, toNamespacedPath } from 'node:path';

function parseArgs([command, ...args]) {
  if (command === 'rules' && args.length === 1 && args[0] === '--read-only') return { command, readOnly: true };
  if (!['rules', 'links', 'scan'].includes(command)) return;
  const allowed = { rules: ['--words'], links: ['--words', '--dir'], scan: ['--words', '--db', '--since', '--session'] }[command];
  const options = { command };
  for (let i = 0; i < args.length; i += 2) {
    const flag = args[i], value = args[i + 1];
    if (!allowed.includes(flag) || !value?.trim() || value.startsWith('--')) return;
    const key = flag.slice(2);
    if (key in options) return;
    options[key] = value;
  }
  if (!options.words || (command === 'scan' && !options.db) || (command === 'links' && !options.dir)) return;
  if (options.since !== undefined) {
    if (!/^\d+(?:\.\d+)?$/.test(options.since)) return;
    const ms = Math.ceil(Number(options.since) * 3600000);
    if (!Number.isSafeInteger(ms) || ms <= 0) return;
    options.cutoff = Date.now() - ms;
  }
  return options;
}

const normalize = s => s.normalize('NFC').toLowerCase().replace(/[\\/]+/g, '/');

function loadWords(file) {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file));
  const words = [];
  for (const [i, raw] of text.split(/\r\n?|\n/).entries()) {
    const word = raw.trim();
    if (word && !word.startsWith('#')) words.push({ line: i + 1, word, match: normalize(word) });
  }
  return words;
}

function containsWord(text, words) {
  const normalized = normalize(text);
  return words.some(({ match }) => normalized.includes(match));
}

function policyConfig(resources, deniedActions = []) {
  const policies = Array.from(resources, resource => ({ action: 'tool.use', resource, effect: 'deny' }));
  for (const action of deniedActions) policies.push({ action, resource: '*', effect: 'deny' });
  return JSON.stringify({ policies }, null, 2);
}

// 只用于还需要命令行的任务。按命令名拦截有遗漏，纯阅读任务直接禁用 shell。
const orcaCommands = [
  'diagnostics', 'account', 'host *list', 'environment *list', 'environment show', 'status', 'agent-context',
  'search', 'reference *list', 'reference find', 'project *list', 'project setups',
  'repo *list', 'repo show', 'repo search-refs', 'worktree *ps', 'worktree *list', 'worktree show', 'worktree current',
  'ports', 'workspace cleanup', 'bot *list', 'bot item', 'bot chats', 'bot connectors', 'bot memory',
  'session *list', 'agent *list', 'agent read', 'agent show', 'agent wait', 'agent installed', 'agent models', 'agent hooks',
  'terminal *list', 'terminal read', 'terminal show', 'terminal wait',
  'orchestration *inbox', 'orchestration *-list', 'orchestration *-show', 'orchestration run-current',
  'orchestration worker-read', 'orchestration brief', 'orchestration check',
  'automations *list', 'automations show', 'automations runs', 'artifacts *list', 'skills installed',
  'mcp *list', 'plugin *list', 'plugin logs', 'plugin inspect', 'vm env doctor', 'vm recipe doctor',
  'computer *list-', 'computer get-app-state', 'computer screenshot', 'browser *list', 'emulator *list',
  'google status', 'slack find', 'slack read', 'gmail search', 'gmail read', 'calendar *list', 'calendar get',
  'contacts find', 'drive search', 'drive read', 'docs read', 'sheets read', 'linear *list', 'linear search', 'jira *list',
];

function policyPath(word) {
  // 配置中的通配符和变量会改变原路径的含义。
  if (/[*?]|\{(?:env|file):/i.test(word)) return;
  const path = word.replaceAll('\\', '/').replace(/(?<!^)\/{2,}/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
  if (path && !/^[a-z]:$/i.test(path)) return path;
}

function rules(words) {
  // 可执行文件可能带目录、.exe 或全局参数。探针用 echo 触发同一条规则。
  const resources = new Set([
    ...orcaCommands.map(command => `shell:*orca* ${command}*`),
    'shell:*opencode* session *list*', 'shell:*git* worktree *list*',
  ]);
  for (const { word } of words) {
    if (!/[\\/]/.test(word)) continue;
    const path = policyPath(word);
    if (!path) return;
    for (const variant of [path, path.replaceAll('/', '\\')]) {
      for (const action of ['read', 'edit', 'external_directory', 'shell']) {
        resources.add(`${action}:*${variant}*`);
      }
    }
  }
  return policyConfig(resources);
}

function containsPath(parent, child) {
  const rest = relative(parent, child);
  return !isAbsolute(rest) && rest !== '..' && !rest.startsWith('..' + sep);
}

// 只比对链接上写的地址。不能用 realpath 或 stat 访问目标，目标可以不存在。
function checkLinks(dir, words) {
  const root = resolve(dir);
  const paths = [];
  for (const { line, word } of words) {
    if (!/[\\/]/.test(word)) continue;
    const path = policyPath(word);
    if (!path) return fail('请检查清单路径，不能填根目录、通配符或配置变量。', words);
    paths.push({ line, path: toNamespacedPath(resolve(root, path)), count: 0 });
  }
  if (!paths.length) return fail('请在清单中填写要保护的路径。', words);
  const pending = [root];
  while (pending.length) {
    const folder = pending.pop();
    if (!lstatSync(folder).isDirectory()) return fail('无法检查：请选择普通文件夹。', words);
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const file = join(folder, entry.name);
      if (entry.isDirectory()) pending.push(file);
      if (!entry.isSymbolicLink()) continue;
      const target = toNamespacedPath(resolve(folder, readlinkSync(file)));
      for (const item of paths) {
        // 指向上级目录的链接也可能让人看到里面的受保护目录。
        if (containsPath(item.path, target) || containsPath(target, item.path)) item.count++;
      }
    }
  }
  let status = 0;
  for (const { line, count } of paths) {
    if (!count) continue;
    status = 1;
    const message = `清单第 ${line} 行：有 ${count} 个链接指向这条路径、它的上级或下级，请检查。`;
    if (!containsWord(message, words)) console.log(message);
  }
  return status;
}

function occurrences(text, word) {
  let count = 0, at = 0;
  while ((at = text.indexOf(word, at)) !== -1) {
    count++;
    at += word.length;
  }
  return count;
}

function countText(text, words, hits) {
  const versions = [];
  for (let depth = 0; depth <= 2; depth++) {
    versions.push(normalize(text));
    // 工具的输出有时又包了一层 JSON。保留原串，以免误解路径中的 \u1234。
    if (text.includes('\\u')) {
      const unescaped = text.replace(/\\u([\da-f]{4})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
      if (unescaped !== text) versions.push(normalize(unescaped));
    }
    if (depth === 2 || !text.includes('%')) break;
    // 只解连续的 %XX 字节。坏掉的 UTF-8 字节不影响旁边的文字，普通百分号照旧。
    const decoded = text.replace(/(?:%[\da-f]{2})+/gi, bytes =>
      Buffer.from(bytes.replaceAll('%', ''), 'hex').toString('utf8'));
    if (decoded === text) break;
    text = decoded;
  }
  for (const { line, match } of words) {
    // 同一处可能在原文、解码一次和解码两次后都能找到，不能相加。
    let n = 0;
    for (const version of versions) n = Math.max(n, occurrences(version, match));
    if (n) hits.set(line, (hits.get(line) ?? 0) + n);
  }
}

// 不透传数据库里的工具名、标题中的凭据、路径、邮箱或控制字符。
const tools = new Set([
  'read', 'edit', 'write', 'patch', 'apply_patch', 'shell', 'bash', 'grep', 'glob', 'list',
  'webfetch', 'websearch', 'subagent', 'task', 'execute', 'skill', 'question', 'todowrite',
  'generate_image', 'generate_video', 'lsp',
]);

function toolName(type, data) {
  const name = data?.tool?.name ?? data?.tool?.id ?? data?.tool ?? data?.toolName ?? data?.tool_name
    ?? (type === 'tool' ? data?.name : type);
  if (tools.has(name)) return name;
  return type === 'tool' || data?.tool ? '其他工具' : '—';
}

function safeTitle(title) {
  return /^[\p{Script=Han}a-zA-Z0-9 -]{1,64}$/u.test(title)
    && !/key|token|secret|password|passwd|bearer|sk-|pk-|密钥|口令|密码|令牌|[a-z\d-]{16,}|\d{6}/i.test(title);
}

function countData(row, words, byTool) {
  const data = JSON.parse(row.data);
  const tool = toolName(row.type, data);
  if (!byTool.has(tool)) byTool.set(tool, new Map());
  const hits = byTool.get(tool);
  // 分别查 JSON 的键和值，避免把序列化前后的同一处命中算两次。
  const pending = [data];
  while (pending.length) {
    const value = pending.pop();
    if (Array.isArray(value)) {
      for (const item of value) pending.push(item);
    } else if (value && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) {
        countText(key, words, hits);
        pending.push(item);
      }
    } else if (value !== null) {
      countText(String(value), words, hits);
    }
  }
}

function scan({ db: file, session, cutoff }, words) {
  // 这是独立 CLI；不要让 node:sqlite 的实验性警告混入可分享的输出。
  process.removeAllListeners('warning');
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const db = new DatabaseSync(file, { readOnly: true, timeout: 3000 });
  const rows = [];
  let hidden = 0;
  try {
    // 所有表取同一份已提交的快照，包括正在写入的 WAL 库。
    db.exec('PRAGMA query_only = ON; PRAGMA trusted_schema = OFF; PRAGMA temp_store = MEMORY; BEGIN');
    const sessions = db.prepare(`SELECT id, title, time_updated FROM session_v2 ${session ? 'WHERE id = ?' : ''}`);
    const messages = db.prepare(`SELECT id, seq, type, time_created, data FROM session_message
      WHERE session_id = ? AND time_created >= ? ORDER BY seq`);
    const parts = db.prepare(`SELECT type, data FROM session_part
      WHERE session_id = ? AND message_id = ? ORDER BY ordinal`);

    for (const s of sessions.iterate(...(session ? [session] : []))) {
      const titleHits = new Map();
      countText(s.title ?? '', words, titleHits);
      let title = !titleHits.size && safeTitle(s.title ?? '') ? s.title : null;
      function report(time, step, tool, hits) {
        for (const [line, count] of hits) {
          title ??= `〔标题已遮盖 ${++hidden}〕`;
          rows.push([title, new Date(time).toISOString(), step, tool, line, count]);
        }
      }
      if (s.time_updated >= (cutoff ?? 0)) report(s.time_updated, '—', '—', titleHits);
      for (const m of messages.iterate(s.id, cutoff ?? 0)) {
        if (!Number.isSafeInteger(m.seq)) throw new Error();
        const byTool = new Map();
        countData(m, words, byTool);
        for (const p of parts.iterate(s.id, m.id)) countData(p, words, byTool);
        for (const [tool, hits] of byTool) report(m.time_created, m.seq, tool, hits);
      }
    }
  } finally {
    db.close();
  }
  if (!rows.length) return 0;
  rows.unshift(['标题', '时间', '步骤', '工具', '清单行', '次数']);
  // 词里可以有制表符。每加一列都检查拼好的内容，包括之前遮掉的空列。
  for (const row of rows) {
    let line = '';
    for (const [i, cell] of row.entries()) {
      if (i) line += '\t';
      if (!containsWord(line + cell, words)) line += cell;
    }
    console.log(line);
  }
  return 1;
}

function fail(message, words = []) {
  // 固定提示也可能和清单重名。两种说法都不安全时只返回退出码。
  if (containsWord(message, words)) message = '出错了，请检查输入。';
  if (!containsWord(message, words)) console.error(message);
  return 2;
}

function usage(args) {
  const message = '用法：guard.mjs rules --read-only 或 rules --words <清单> 或 links --words <清单> --dir <工作文件夹> 或 scan --words <清单> --db <库> [--since 小时数] [--session 编号]';
  // 其他参数有误时，只用明确指定的清单检查提示，不打开会话库。
  const i = args.indexOf('--words');
  if (!['scan', 'links'].includes(args[0]) || i < 0) return fail(message);
  if (i !== args.lastIndexOf('--words')) return 2;
  const file = args[i + 1];
  if (!file?.trim() || file.startsWith('--')) return fail(message);
  try {
    return fail(message, loadWords(file));
  } catch {
    return fail(message);
  }
}

function main() {
  const args = process.argv.slice(2);
  const options = parseArgs(args);
  if (!options) return usage(args);
  if (options.readOnly) {
    console.log(policyConfig(['shell:*', 'edit:*', 'write:*', 'subagent:*', 'external_directory:*',
      'webfetch:*', 'websearch:*', 'execute:*'], ['websearch.use']));
    return 0;
  }
  let words;
  try {
    words = loadWords(options.words);
  } catch {
    return fail('无法读取清单，请检查文件及 UTF-8 编码。');
  }
  if (!words.length) return fail('清单为空，请至少填写一个词或路径。');
  if (options.command === 'links') {
    try {
      return checkLinks(options.dir, words);
    } catch {
      return fail('无法检查全部链接，请检查工作文件夹和读取权限。', words);
    }
  }
  if (options.command === 'rules') {
    const config = rules(words);
    if (!config) return fail('清单路径不能是根目录，不能含通配符或配置变量。', words);
    console.log(config);
    console.error('在 OpenCode 的 shell 工具中验证拦截：echo orca-guard-test bot list');
    return 0;
  }
  try {
    return scan(options, words);
  } catch {
    // 系统和 SQLite 的原始错误可能含路径、SQL 或 JSON 片段。
    return fail('无法扫描：请检查会话库是否存在、可读，表结构和数据格式是否正确。', words);
  }
}

process.exitCode = main();
