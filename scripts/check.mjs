// 在任意目录运行 node <仓库>/scripts/check.mjs。只读本地文件，不执行页面脚本。
import { readdirSync, readFileSync } from 'node:fs';
import { posix as path } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const files = new Set();
const dirs = new Set();
const anchors = new Map();
const links = [];
const scenes = [];
const problems = [];
const page = 'docs/index.html';
const guide = 'platforms/orca-setup.md';
const handoff = '我用的是 Orca，已经配置到第 4 步。';
const error = (file, line, message) => problems.push(`${file}:${line}: ${message}`);
const lineAt = (text, offset) => text.slice(0, offset).split('\n').length;
const blank = text => text.replace(/[^\n]/g, ' ');

// 用实际目录项比对大小写。链接只查这份清单，绝不沿链接读取仓库外的文件。
function walk(dir) {
  dirs.add(dir);
  for (const entry of readdirSync(root + dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file);
    if (entry.isFile()) files.add(file);
  }
}

function read(file) {
  if (!files.has(file)) {
    error(file, 1, '缺少必需文件');
    return '';
  }
  return readFileSync(root + file, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

function entities(text) {
  const names = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: '\u00a0' };
  return text.replace(/&(amp|quot|apos|lt|gt|nbsp|#\d+|#x[\da-f]+);/gi, (all, key) => {
    if (key in names) return names[key];
    const n = Number(key.slice(1).replace(/^x/i, '0x'));
    return n <= 0x10ffff ? String.fromCodePoint(n) : all;
  });
}

function link(file, line, raw) {
  const url = entities(raw.trim());
  if (!url || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(url)) return;
  links.push({ file, line, url });
}

function checkLink({ file, line, url }) {
  // 先分离查询串和片段，再分别解码，以免把文件名中的 %23 当作锚点。
  const [before, hash] = url.split(/#(.*)/s);
  let name, id;
  try {
    name = decodeURIComponent(before.split('?')[0]);
    id = decodeURIComponent(hash || '');
  } catch {
    return error(file, line, `URL 编码错误：${url}`);
  }
  let target = name ? path.join(name.startsWith('/') ? '.' : path.dirname(file), name) : file;
  target = target.replace(/\/$/, '');
  if (dirs.has(target)) {
    if (!id) return;
    const index = ['README.md', 'index.html'].map(n => path.join(target, n));
    target = index.find(f => files.has(f)) || target;
  } else if (!files.has(target)) {
    return error(file, line, `找不到目标：${url}`);
  }
  if (id && !anchors.has(target) && /\.(?:html?|svg)$/i.test(target) && files.has(target)) {
    const ids = new Set();
    htmlTags(target, read(target).replace(/<!--[\s\S]*?-->/g, blank), ids, true);
    anchors.set(target, ids);
  }
  if (id && !anchors.get(target)?.has(id)) error(file, line, `找不到标题或 id：${url}`);
}

// GitHub 标题锚点保留中文、数字、下划线和连字符。重名时依次加 -1、-2。
function headingId(title, used) {
  const plain = title.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]*>/g, '')
    .replace(/(^|\s)_{1,2}(.+?)_{1,2}(?=\s|$)/g, '$1$2');
  const base = entities(plain.trim()).toLowerCase().replace(/[^\p{L}\p{N}\p{M}_ -]/gu, '').replaceAll(' ', '-');
  let id = base;
  for (let n = 1; used.has(id); n++) id = `${base}-${n}`;
  return id;
}

const blocks = [];
const extraPrompts = [];
const looksLikePrompt = text => /去 https?:\/\/\S+ 读 ENROLL\.md|学完告诉我你能帮我做什么，再问我第一个任务/.test(text);

function markdown(file, text) {
  const ids = new Set();
  anchors.set(file, ids);
  const lines = text.split('\n');
  let fence, section, previous = '';
  const body = lines.map((raw, i) => {
    const line = raw.replace(/^(?: {0,3}> ?)+/, '');
    const mark = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (mark && mark[1].startsWith(fence) && !mark[2].trim()) fence = null;
      else blocks.at(-1).lines.push(raw);
      return '';
    }
    if (mark) {
      fence = mark[1];
      blocks.push({ file, section, line: i + 2, lines: [] });
      previous = '';
      return '';
    }
    if (/^(?: {4}|\t)/.test(line) && !previous) return '';
    if (looksLikePrompt(line)) extraPrompts.push({ file, line: i + 1, text: line.replace(/^`(.*)`$/, '$1') });
    const atx = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*$/);
    if (atx) {
      const title = atx[2].replace(/\s+#+$/, '');
      ids.add(headingId(title, ids));
      if (atx[1].length <= 2) section = title;
    } else if (previous && /^ {0,3}(?:=+|-+)\s*$/.test(line)) {
      ids.add(headingId(previous, ids));
    }
    previous = atx ? '' : line.trim();
    return line;
  }).join('\n').replace(/(?<![\\`])(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g, blank);

  // 同时覆盖图片、尖括号包住的路径、成对括号、可选标题和引用式链接定义。
  const inline = /(?<!\\)\[(?:[^\[\]\\]|\\.|\[[^\]]*\])*\]\(\s*(?:<([^>\n]+)>|((?:\\.|[^\s()\\]|\([^()\s]*\))+))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g;
  const destination = (m, url) => link(file, lineAt(body, m.index), url.replace(/\\([()\\ ])/g, '$1'));
  for (const m of body.matchAll(inline)) destination(m, m[1] ?? m[2]);
  const refs = new Set();
  const label = s => s.trim().replace(/\s+/g, ' ').toLowerCase();
  for (const m of body.matchAll(/^ {0,3}\[([^\]\n]+)\]:\s*(?:<([^>\n]+)>|(\S+))/gm)) {
    refs.add(label(m[1]));
    destination(m, m[2] ?? m[3]);
  }
  for (const m of body.matchAll(/(?<!\\)\[([^\[\]\n]+)\]\[([^\[\]\n]*)\]/g)) {
    const key = m[2] || m[1];
    if (!refs.has(label(key))) error(file, lineAt(body, m.index), `找不到链接定义：[${key}]`);
  }
  htmlTags(file, body, ids);
}

const pagePrompts = [];
const cssUrl = /url\(\s*(["']?)(.*?)\1\s*\)/gi;
function htmlTags(file, text, ids, idsOnly = false) {
  for (const tag of text.matchAll(/<([a-z][\w:-]*)(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi)) {
    const attr = /\s+([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    for (const m of tag[0].matchAll(attr)) {
      const key = m[1].toLowerCase();
      const value = m[2] ?? m[3] ?? m[4] ?? '';
      const line = lineAt(text, tag.index + m.index + m[0].search(/\S/));
      if (key === 'id' || (key === 'name' && tag[1].toLowerCase() === 'a')) ids.add(entities(value));
      if (idsOnly) continue;
      if (['src', 'href', 'poster', 'action', 'xlink:href'].includes(key)) link(file, line, value);
      if (key === 'style') {
        for (const src of value.matchAll(cssUrl)) link(file, line, src[2]);
      }
      if (key === 'srcset') {
        for (const src of value.matchAll(/(?:^|,)\s*(data:\S+|[^\s,]+)(?:\s+[^,]*)?/gi)) link(file, line, src[1]);
      }
      if (file !== page) continue;
      if (key === 'data-bs-scene') scenes.push({ line, name: entities(value) });
      if (key === 'id' && value === 'prompt') {
        const rest = text.slice(tag.index + tag[0].length);
        const end = rest.search(new RegExp(`</${tag[1]}\\s*>`, 'i'));
        pagePrompts.push({ file, line, text: end < 0 ? '' : entities(rest.slice(0, end).replace(/<[^>]*>/g, '')) });
      }
    }
  }
}

function withoutComments(js) {
  return js.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
    token => token.startsWith('/') ? blank(token) : token);
}

function html(file, text) {
  const ids = new Set();
  anchors.set(file, ids);
  // 页面的视频在点击时才设置 movie.src，不能只看 HTML 属性。
  const body = text.replace(/(<(script|style)\b[^>]*>)([\s\S]*?)<\/\2\s*>/gi, (all, open, type, code, offset) => {
    const js = type.toLowerCase() === 'script';
    const pattern = js ? /\.(?:src|poster|href)\s*=\s*(["'`])([^"'`]+)\1/g : cssUrl;
    const clean = js ? withoutComments(code) : code.replace(/\/\*[\s\S]*?\*\//g, blank);
    for (const m of clean.matchAll(pattern)) {
      link(file, lineAt(text, offset + open.length + m.index), m[2]);
    }
    if (js) checkCopy(file, clean, lineAt(text, offset + open.length));
    return open + blank(all.slice(open.length));
  });
  htmlTags(file, body, ids);
  checkCopy(file, entities(body));
}

function checkScenes(js) {
  // 只读真正的注册表；注释里的用例和 BEST 里的定格时间都不能证明场景存在。
  const table = js.match(/\b(?:var|let|const)\s+SCENES\s*=\s*\{([^}]*)\}/)?.[1] || '';
  const names = new Set(Array.from(table.matchAll(/(?:^|,)\s*["']?([\w$-]+)["']?\s*:/g), m => m[1]));
  for (const { line, name } of scenes) {
    if (!names.has(name)) error(page, line, `docs/scenes.js 的 SCENES 未注册：${name || '（空名称）'}`);
  }
}

function promptDiff(expected, actual) {
  // 按 Unicode 码点计数，避免把扩展汉字或 emoji 拆成两个字符。
  const want = Array.from(expected);
  const got = Array.from(actual);
  let at = 0;
  while (at < want.length && want[at] === got[at]) at++;

  const spaces = { ' ': '␠', '\n': '\\n', '\t': '\\t', '\u3000': '全角空格', '\u00a0': '不换行空格' };
  const visible = ch => spaces[ch] ?? ch;
  function excerpt(chars) {
    const before = chars.slice(Math.max(0, at - 10), at).map(visible).join('');
    const after = chars.slice(at + 1, at + 11).map(visible).join('');
    const here = at === chars.length ? '文本结束' : visible(chars[at]);
    return `${at > 10 ? '…' : ''}${before}【${here}】${after}${chars.length > at + 11 ? '…' : ''}`;
  }
  return `首处差异在第 ${at + 1} 个字符（␠ 为空格，\\n 为换行）\n  预期：${excerpt(want)}\n  实际：${excerpt(got)}`;
}

function checkPrompts() {
  // README 是用户复制的原文；ENROLL 说明接手流程，只引用交班前缀。
  const source = blocks.find(b => b.file === 'README.md' && b.section === '一条提示词入学');
  const transfer = blocks.find(b => b.file === guide && b.section === '4. 交班');
  if (!transfer) error(guide, 1, '缺少第 4 步交班提示词');
  if (!pagePrompts.length) error(page, 1, '缺少 #prompt 入学提示词');
  if (!source?.lines.join('\n').trim()) return error('README.md', source?.line ?? 1, '缺少入学提示词原文');
  const prompt = source.lines.join('\n');
  const compare = (file, line, text, prefix = '') => {
    const expected = prefix + prompt;
    if (text === expected) return;
    const note = prefix ? '（含交班前缀，从交班句开头计数）' : '';
    error(file, line, `入学提示词与 README.md:${source.line} 不一致${note}，${promptDiff(expected, text)}`);
  };
  for (const copy of pagePrompts) compare(copy.file, copy.line, copy.text);
  for (const block of blocks) {
    if (block === source) continue;
    const text = block.lines.join('\n');
    if (block === transfer) compare(block.file, block.line, text, handoff);
    else if (looksLikePrompt(text)) extraPrompts.push({ file: block.file, line: block.line, text });
  }
  for (const { file, line, text } of extraPrompts) {
    compare(file, line, text, text.startsWith(handoff) ? handoff : '');
  }
}

function checkCopy(file, text, firstLine = 1) {
  for (const m of text.matchAll(/无限额度/g)) error(file, firstLine - 1 + lineAt(text, m.index), '用户文案含“无限额度”');
}

walk('.');
const markdownFiles = [...files].filter(file => /\.(?:md|markdown|mdown)$/i.test(file));
for (const file of markdownFiles) {
  const text = read(file).replace(/<!--[\s\S]*?-->/g, blank);
  markdown(file, text);
  if (file === 'ENROLL.md' && !text.includes(handoff)) {
    error(file, lineAt(text, Math.max(0, text.indexOf('交班'))), `缺少交班说明：${handoff}`);
  }
  checkCopy(file, text);
}
html(page, read(page).replace(/<!--[\s\S]*?-->/g, blank));
for (const file of files) {
  if (!/^docs\/.*\.m?js$/i.test(file)) continue;
  const js = withoutComments(read(file));
  checkCopy(file, js);
  if (file === 'docs/scenes.js') checkScenes(js);
}
for (const ref of links) checkLink(ref);
checkPrompts();
if (scenes.length && !files.has('docs/scenes.js')) error(page, scenes[0].line, '缺少动画注册表 docs/scenes.js');
if (problems.length) {
  for (const problem of problems) console.error(problem);
  console.error(`检查失败：${problems.length} 处问题。`);
  process.exitCode = 1;
} else {
  console.log(`检查通过：${markdownFiles.length} 份 Markdown、${links.length} 处本地链接和资源、入学提示词、${scenes.length} 处动画及用户文案。`);
}
