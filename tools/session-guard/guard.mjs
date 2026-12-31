// Node 24。只读用户明确给出的文件，不查找配置或会话库。
import { readFileSync } from 'node:fs';

function parseArgs([command, ...args]) {
  if (command === 'rules' && args.length === 1 && args[0] === '--read-only') return { command, readOnly: true };
  const allowed = command === 'rules' ? ['--words'] : ['--words', '--db', '--since', '--session'];
  if (command !== 'rules' && command !== 'scan') return;
  const options = { command };
  for (let i = 0; i < args.length; i += 2) {
    const flag = args[i], value = args[i + 1];
    if (!allowed.includes(flag) || !value?.trim() || value.startsWith('--')) return;
    const key = flag.slice(2);
    if (key in options) return;
    options[key] = value;
  }
  if (!options.words || (command === 'scan' && !options.db)) return;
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

function policyConfig(resources) {
  const policies = Array.from(resources, resource => ({ action: 'tool.use', resource, effect: 'deny' }));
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

function rules(words) {
  // 可执行文件可能带目录、.exe 或全局参数。探针用 echo 触发同一条规则。
  const resources = new Set([
    ...orcaCommands.map(command => `shell:*orca* ${command}*`),
    'shell:*opencode* session *list*', 'shell:*git* worktree *list*',
  ]);
  for (const { word } of words) {
    if (!/[\\/]/.test(word)) continue;
    // 配置中的通配符和变量会改变原路径的含义。
    if (/[*?]|\{(?:env|file):/i.test(word)) return;
    const path = word.replaceAll('\\', '/').replace(/(?<!^)\/{2,}/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
    if (!path || /^[a-z]:$/i.test(path)) return;
    for (const variant of [path, path.replaceAll('/', '\\')]) {
      for (const action of ['read', 'edit', 'external_directory', 'shell']) {
        resources.add(`${action}:*${variant}*`);
      }
    }
  }
  return policyConfig(resources);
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
  const plain = normalize(text);
  // 工具的输出有时又包了一层 JSON。保留原串匹配，以免误解路径中的 \u1234。
  const decoded = text.includes('\\u')
    ? normalize(text.replace(/\\u([\da-f]{4})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))))
    : plain;
  for (const { line, match } of words) {
    let n = occurrences(plain, match);
    if (decoded !== plain) n = Math.max(n, occurrences(decoded, match));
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
  // 清单也可能与工具名、表头或数字重名。输出前再查一次所有列。
  for (const row of rows) {
    console.log(row.map(cell => {
      const text = normalize(String(cell));
      return words.some(({ match }) => text.includes(match)) ? '' : cell;
    }).join('\t'));
  }
  return 1;
}

function fail(message) {
  console.error(message);
  return 2;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (!options) return fail('用法：guard.mjs rules --read-only 或 rules --words <清单> 或 scan --words <清单> --db <库> [--since 小时数] [--session 编号]');
  if (options.readOnly) {
    console.log(policyConfig(['shell:*', 'edit:*', 'write:*', 'subagent:*', 'external_directory:*']));
    return 0;
  }
  let words;
  try {
    words = loadWords(options.words);
  } catch {
    return fail('无法读取清单，请检查文件及 UTF-8 编码。');
  }
  if (!words.length) return fail('清单为空，请至少填写一个词或路径。');
  if (options.command === 'rules') {
    const config = rules(words);
    if (!config) return fail('清单路径不能是根目录，不能含通配符或配置变量。');
    console.log(config);
    console.error('在 OpenCode 的 shell 工具中验证拦截：echo orca-guard-test bot list');
    return 0;
  }
  try {
    return scan(options, words);
  } catch {
    // 系统和 SQLite 的原始错误可能含路径、SQL 或 JSON 片段。
    return fail('无法扫描：请检查会话库是否存在、可读，表结构和数据格式是否正确。');
  }
}

process.exitCode = main();
