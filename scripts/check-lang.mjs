// node scripts/check-lang.mjs。只读本地文件，不运行网页里的代码。
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const home = fileURLToPath(new URL('../', import.meta.url));
const site = 'https://shiyimingcqu.github.io/botschool/';
const blob = 'https://github.com/shiyimingcqu/botschool/blob/main/';

// 只允许一对文件里各出现一次的确切差异。两边相同、移除或换了目标都要复查。
const exceptions = [
  ['README.md', '', 'README.md', '英文 README 有回到中文版的入口'],
  ['README.md', '', site + 'en.html', '英文 README 另列英文介绍页入口'],
  ['docs/index.html', '#film', '#demo', '英文短片还没做好，页首按钮先指向演示'],
  ['docs/index.html', 'film.js', '', '只有中文页播放短片'],
  ['docs/index.html', 'player.js', '', '短片播放器只供中文页使用'],
  ['docs/index.html', '', blob + 'README.en.md#optional-install-the-team-building-skill-yourself-first', '英文页另有安装步骤，命令和环境要求仍要核对'],
];

// 每条记录同时保留原文、行号和用于比较的值。删去标记时保留换行。
const blank = text => text.replace(/[^\n]/g, ' ');
const as = (part, value) => ({ ...part, value });
const at = (src, offset, text) => ({ file: src.file, line: src.line + src.text.slice(0, offset).split('\n').length - 1, text });
const parts = (src, re, group = 0) => Array.from(src.text.matchAll(re), m => at(src, m.index + m[0].indexOf(m[group]), m[group]));
const plain = s => s.replace(/<[^>]*>/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  .replace(/&(?:nbsp|#160);/gi, ' ').replaceAll('&amp;', '&').replace(/\s+/g, ' ').trim();
const show = r => `${r.file}:${r.line}：${r.text.trim() || '（缺少）'}`;
const missing = src => at(src, 0, '');
const tag = /<(?:html|meta|link|a|script|code)\b(?:[^<>"']|"[^"]*"|'[^']*')*>/gi;
function tags(src) {
  return parts(src, tag).map(part => {
    const attr = {};
    for (const m of part.text.matchAll(/\s+([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      attr[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4];
    }
    return { ...part, name: part.text.match(/^<(\w+)/)[1].toLowerCase(), attr };
  });
}

function readme(src) {
  const blocks = parts(src, /^```[^\n]*\n([\s\S]*?)\n```[ \t]*$/gm, 1);
  const body = { ...src, text: src.text.replace(/^```[^\n]*\n[\s\S]*?\n```[ \t]*$/gm, blank) };
  const tables = parts(body, /(?:^\|[^\n]+\|[ \t]*(?:\n|$))+/gm).map(table =>
    parts(table, /^\|.*\|/gm).filter((_, i) => i !== 1).map(row =>
      row.text.slice(1, -1).split('|').map(text => ({ ...row, text: text.trim() }))));
  const headings = parts(body, /^#+\s+(.+)$/gm, 1).map(h => plain(h.text).toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}_ -]/gu, '').replaceAll(' ', '-'));
  const links = parts(body, /\]\(<?([^\s)>]+)>?(?:\s+"[^"]*")?\)/g, 1);
  const inline = parts(body, /`([^`\n]+)`/g, 1).map(p => as(p, p.text.replace(/^((?:orca --dir|--orca-dir) )"[^"]+"$/, '$1"…"').replace(/^(--shots )<[^>]+>$/, '$1<…>')));
  const text = body.text.replace(/\]\([^)]+\)|`[^`\n]+`/g, blank).replace(/[*[\]]/g, ' ');
  const linkedRows = dir => tables.find(rows => rows.some(([p]) => p.text.includes(`](${dir}/`))) || [];
  return { ...src, links, headings, inline, prose: { ...src, text }, prompt: blocks[0], install: blocks[1],
    features: tables[0] || [], lessons: linkedRows('course').length ? linkedRows('course') : tables[2] || [],
    platforms: linkedRows('platforms').length ? linkedRows('platforms') : tables[3] || [] };
}

function page(src, lang, url) {
  const start = src.text.search(/<nav\b/i);
  const head = { ...src, text: src.text.slice(0, Math.max(0, start)) };
  const body = at(src, Math.max(0, start), src.text.slice(Math.max(0, start)));
  const all = tags(src);
  const nav = parts(body, /<nav\b[^>]*>[\s\S]*?<\/nav>/gi)[0] || missing(body);
  const switcher = tags(nav).filter(t => t.name === 'a' && 'hreflang' in t.attr);
  const links = all.filter(t => ['a', 'script', 'link'].includes(t.name) &&
    !['alternate', 'icon'].includes(t.attr.rel) && !switcher.some(s => s.line === t.line && s.text === t.text))
    .map(t => ({ ...t, text: t.attr.href ?? t.attr.src ?? '' }));
  const features = parts(body, /<tr\b[^>]*>[\s\S]*?<\/tr>/gi).map(row =>
    parts(row, /<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi, 1).map(p => ({ ...p, text: plain(p.text) })));
  const code = id => parts(body, /<code\b[^>]*>[\s\S]*?<\/code>/gi).find(c => tags(c)[0]?.attr.id === id);
  const text = body.text.replace(/<code\b[^>]*>[\s\S]*?<\/code>|<i>\d+<\/i>/gi, blank).replace(/<[^>]+>/g, blank);
  const labels = parts(body, /aria-label="([^"]+)"/g, 1);
  const footer = parts(body, /<footer\b[^>]*>[\s\S]*?<\/footer>/gi)[0] || missing(body);
  return { ...src, lang, url, head, meta: tags(head), switcher, nav, links, features, footer, labels,
    prose: { ...body, text }, prompt: code('prompt'), install: code('install') };
}

// 每份平台说明对应一个安装参数。文件名提供命令拼法，标题提供产品名和括号内的译名。
function platformIndex(root, entries) {
  const guides = [], aliases = new Map();
  const key = s => s.toLowerCase().replace(/[\s-]/g, '');
  for (const entry of entries) {
    if (!entry.isFile() || !/\.md$/.test(entry.name) || /(?:^README|-setup)\.md$/i.test(entry.name)) continue;
    const file = `platforms/${entry.name}`, id = entry.name.slice(0, -3);
    const title = readFileSync(join(root, file), 'utf8').match(/^#\s+(.+)$/m)?.[1] || id;
    guides.push({ file, line: 1, text: title, value: id });
    for (const name of [id, ...title.split(/[（）()]/)]) if (name.trim()) aliases.set(key(name), id);
  }
  const pattern = [...aliases.keys()].sort((a, b) => b.length - a.length).map(name =>
    [...name].map(c => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[ -]*')).join('|');
  const re = new RegExp(`(?<![a-z0-9])(?:${pattern || '(?!)'})(?![a-z0-9])`, 'gi');
  const identify = name => aliases.get(key(name));
  const names = src => [...new Map(parts(src, re).map(p => {
    const id = identify(p.text);
    return [id, as(p, id)];
  })).values()];
  return { guides, names, identify };
}

// 表格里既有“能/不能”，也有“临时组队”和“由主对话转达”，后两者不可互换。
function cell(p) {
  const s = plain(p.text);
  if (/临时|干完就散|temporar|disband|short.lived|disperse|leave (?:when|after)|one.off|session.only/i.test(s)) return '临时';
  if (/转达|主对话|relay|(?:main|primary|parent) (?:chat|conversation|session|thread)|via the lead/i.test(s)) return '转达';
  if (/不能|没有|没接|不支持|不可|^否|^[×✗✘❌—-]|\b(?:no|not|unavailable|unsupported|cannot|can['’]t)\b/i.test(s)) return '无';
  if (/^(?:能|有|支持|可以|可用|是|[✓✔✅]|yes\b|available\b|supported\b|can\b|included\b|built.in|works\b)/i.test(s)) return '有';
  return s.toLowerCase();
}

const words = ['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve'];
const digit = s => s === '两' || s === 'both' ? 2 : words.includes(s) ? words.indexOf(s) :
  '零一二三四五六七八九十'.includes(s) ? '零一二三四五六七八九十'.indexOf(s) : Number(s.replaceAll(',', ''));
const number = /\d+(?:,\d{3})*(?:\.\d+)*|(?<=归)零|\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|both)\b|[一二两三四五六七八九十](?=\s*(?:个|件事|项|问|节|块|家|分钟|秒|句|行))/gi;

// 比较有单位的量和其余阿拉伯数字。忽略不表数量的 “one” 和 “一”（比如 one of / 一直）。
function numbers(src) {
  const out = [];
  for (const m of src.text.matchAll(number)) {
    const raw = m[0].toLowerCase();
    const before = src.text.slice(Math.max(0, m.index - 50), m.index).trimEnd();
    const tail = src.text.slice(m.index + m[0].length);
    const next = tail.trimStart();
    if (/node(?:\.js)?\s*v?$/i.test(before)) continue; // 版本和下限一起查
    let n = digit(raw), unit = '数字';
    const time = next.match(/^-?(分钟半?|分半|秒|seconds?\b|minutes?\b|secs?\b|mins?\b)/i)?.[0];
    const tokens = next.match(/^(亿|万|billion|million)?\s*tokens?\b/i);
    if (time) {
      unit = '秒';
      if (/分|min/i.test(time)) n = (n + (time.includes('半') ? 0.5 : 0)) * 60;
    } else if (tokens) {
      unit = /最多|至多|up to|as many as|maximum(?: of)?/i.test(before) ? 'token 上限' : 'token';
      n *= ({ 亿: 1e8, 万: 1e4, billion: 1e9, million: 1e6 })[tokens[1]?.toLowerCase()] || 1;
    } else if (/^(?:节课|(?:course )?lessons?\b|classes\b)/i.test(next)) unit = '课数';
    else if (/^个?\s*GPT-/i.test(next)) unit = '子代理数';
    else if (/GPT-$/i.test(before)) { unit = 'GPT'; n = raw; }
    else if (/^(?:多条|\+?\s*(?:assignments?|tasks?|jobs?)\b|条派活)/i.test(next)) unit = /^[多+]/.test(next) || /(?:over|more than)$/i.test(before) ? '派活超过' : '派活';
    else if (/^(?:件事|问|项(?!对照|接入)|questions?\b|things\b)/i.test(next)) unit = '问题数';
    else if (/^(?:个\s*)?(?:技能|skills?\b)/i.test(next)) unit = '技能数';
    else if (/^(?:个\s*)?(?:平台|platforms?\b)/i.test(next) ||
      // 中文列完平台后会省掉名词，比如“只用其中一个就行”。英文仍写 one platform。
      (/只用其中$/.test(before) && next.startsWith('个') && /平台/.test(src.text.slice(src.text.lastIndexOf('\n', m.index) + 1, m.index)))) unit = '平台数';
    else if (/^(?:项接入|connections?\b)/i.test(next)) unit = '接入数';
    else if (/^(?:行(?!运行)|lines?\b)/i.test(next)) unit = '行数';
    else if (/^(?:项对照|items?\b)/i.test(next)) unit = '对照项';
    else if (/^(?:句(?!话)|quotes?\b|quoted sentences?\b)/i.test(next)) unit = '引文';
    else if (['both','一','one'].includes(raw)) continue;
    const prefix = src.text.slice(Math.max(0, m.index - 24), m.index).split(/[。！？，,;；\n]/).at(-1);
    const text = prefix + m[0] + tail.split(/[。！？;；\n]/)[0].slice(0, 32);
    out.push(as(at(src, m.index, text), `${unit}=${n}`));
  }
  return out;
}

function engines(src) {
  return parts(src, /(?:至少|需要|>=|at least\s+)?Node(?:\.js)?\s*(?:>=?\s*)?v?\d+(?:\.\d+)*(?:\+|\s*(?:或更新版本|以上版本|or (?:newer|later|above|higher)|and (?:newer|later|above|higher)))?/gi)
    .map(p => as(p, p.text.match(/\d+(?:\.\d+)*/)[0] + (/至少|>=|\+|以上|或更新|at least|(?:or|and) /i.test(p.text) ? '+' : '')));
}

function requirements(src) {
  const results = [];
  for (const [key, re] of [
    ['Windows', /\bWindows\b/g], ['Codex CLI', /\bCodex CLI\b/gi], ['Muse 桌面版', /Muse\s*(?:桌面版|desktop)/gi],
    ['macOS/Linux', /\b(?:macOS|Mac|Linux)\b/gi], ['浏览器', /\b(?:Edge|Chrome)\b/gi],
    ['ChatGPT 套餐', /ChatGPT\s*(?:套餐|plan|subscription)/gi],
    ['Dot 每日限额', /每天有上限|daily (?:usage )?(?:limit|cap|quota)|limit per day/gi],
  ]) {
    for (const m of src.text.matchAll(re)) {
      const near = src.text.slice(Math.max(0, m.index - 52), m.index).split(/[。！？;；.\n]/).at(-1);
      const after = src.text.slice(m.index + m[0].length, m.index + m[0].length + 32);
      const neg = /(?:不需要|无需|不必|no longer|(?:not|n['’]t) (?:need|require)|without|\bno\b)[^,，]*$/i.test(near) ||
        /^\s*(?:is (?:not required|optional)|isn['’]t required|可选)/i.test(after);
      const value = ['浏览器','macOS/Linux'].includes(key) ? m[0].toLowerCase() : key;
      results.push(as(at(src, m.index - near.length, near + m[0] + after.split(/[。！？;；.\n]/)[0]), (neg ? '无需' : '') + value));
    }
  }
  return results;
}

export function checkLang(root = home) {
  const errors = [];
  const report = (label, left, right) => errors.push(`${label}\n  ${show(left)}\n  ${show(right)}`);
  const unavailable = new Set();
  function load(file, label) {
    let text = '';
    try {
      text = readFileSync(join(root, file), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
        .replace(/<!--[\s\S]*?-->/g, blank);
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      unavailable.add(file);
      errors.push(`${file}:1：缺少${label}。请从完整的项目副本恢复 ${file}，再运行 node scripts/check-lang.mjs。已继续检查其余文件。`);
    }
    return { file, text, line: 1 };
  }
  const zh = readme(load('README.md', '中文 README'));
  const en = readme(load('README.en.md', '英文 README'));
  const cnPage = page(load('docs/index.html', '中文介绍页'), 'zh-CN', site);
  const enPage = page(load('docs/en.html', '英文介绍页'), 'en', site + 'en.html');
  const js = load('docs/page.js', '组队演示脚本');
  const available = doc => !unavailable.has(doc.file);

  // 先抵消相同的值，保留重复次数，不要求两种语言按同一顺序叙述。
  function compare(label, left, right, a, b, links = false) {
    if (!available(left) || !available(right)) return;
    const extra = [...b];
    const absent = a.filter(p => {
      const i = extra.findIndex(q => p.value === q.value);
      if (i === -1) return true;
      extra.splice(i, 1);
      return false;
    });
    if (links) for (const [file, x, y, reason] of exceptions) {
      if (left.file !== file) continue;
      const i = absent.findIndex(p => p.value === x), j = extra.findIndex(p => p.value === y);
      if ((x && i < 0) || (y && j < 0)) {
        report(`这条例外已过期，请复查：${reason}`, a.find(p => p.value === x) ?? missing(left), b.find(p => p.value === y) ?? missing(right));
        continue;
      }
      if (x) absent.splice(i, 1);
      if (y) extra.splice(j, 1);
    }
    for (let i = 0; i < Math.max(absent.length, extra.length); i++) {
      report(label, absent[i] ?? missing(left), extra[i] ?? missing(right));
    }
  }

  function checkFeatures(a, b) {
    const rows = doc => as(doc.features[0]?.[0] ?? missing(doc), doc.features.length - 1);
    const x = rows(a), y = rows(b);
    if (x.value !== y.value || x.value < 1) report(`对比表行数：${x.value} / ${y.value}`, x, y);
    for (let i = 0; i < Math.min(a.features.length, b.features.length); i++) {
      const left = a.features[i], right = b.features[i];
      if (left.length !== 3 || right.length !== 3) report(`对比表第 ${i + 1} 行应有三列`, left[0], right[0]);
      if (!left[0].text || !right[0].text) report('对比表缺行名', left[0], right[0]);
      if (i === 0) {
        if (left[1]?.text !== 'Orca' || right[1]?.text !== 'Orca') report('对比表平台名不一致', left[1] ?? left[0], right[1] ?? right[0]);
        continue;
      }
      for (const j of [1, 2]) {
        const p = left[j] ?? missing(left[0]), q = right[j] ?? missing(right[0]);
        if (!p.text || !q.text || cell(p) !== cell(q) || /Windows/i.test(p.text) !== /Windows/i.test(q.text)) {
          report(`对比表第 ${i} 项、第 ${j + 1} 列：${left[0].text} / ${right[0].text}`, p, q);
        }
      }
    }
  }

  function compareCode(key, a, b) {
    if (!available(a) || !available(b)) return;
    const prompt = key === 'prompt';
    const title = prompt ? '入学提示词中的仓库地址或文件名' : '安装命令、下载地址或版本号';
    const get = doc => {
      const p = doc[key] || missing(doc);
      const s = plain(p.text);
      if (!prompt) return as(p, s);
      // “在仓库里读文件”和“读这个仓库里的文件”可以使用不同的语序。
      const urls = s.match(/https?:\/\/[\w./?&=#%-]+[\w/#%-]/gi) || [];
      const files = s.match(/[\w./-]+\.md\b/gi) || [];
      return as(p, [...urls, ...files].join(' '));
    };
    const x = get(a), y = get(b);
    if (x.value !== y.value || !x.value || (prompt && !/^https?:\/\/\S+ \S+\.md$/.test(x.value)) ||
        (!prompt && !/^npx https:\/\/\S+\/v\d+\.\d+\.\d+\S*\.tar\.gz \S+/.test(x.value))) report(title, x, y);
  }

  const documents = [zh, en, cnPage, enPage].filter(available);
  for (const [a, b] of [[zh, en], [cnPage, enPage], [available(zh) ? zh : en, available(cnPage) ? cnPage : enPage]]) {
    if (!available(a) || !available(b)) continue;
    compareCode('prompt', a, b);
    checkFeatures(a, b);
  }
  compareCode('install', zh, en);
  compareCode('install', available(zh) ? zh : en, enPage);
  if (cnPage.install) compareCode('install', cnPage, enPage);
  const commands = d => d.inline.filter(p => !/^\s*- /.test(d.text.split('\n')[p.line - 1]));
  compare('安装选项或命令不一致', zh, en, commands(zh), commands(en));
  compare('Node.js 版本或下限不同', zh, en, engines(zh.prose), engines(en.prose));
  for (const doc of [enPage, cnPage]) if (doc.install || doc === enPage) {
    compare('安装需要的 Node.js 版本不同', zh, doc, engines(zh.prose).slice(0, 1), engines(doc.prose));
  }

  const dirs = new Map();
  const folder = dir => entries('').some(e => e.isDirectory() && e.name === dir) ? entries(dir) : [];
  const { guides, names, identify } = platformIndex(root, folder('platforms'));
  if (!guides.length) errors.push('platforms/:1：没有找到平台说明，请恢复 platforms 文件夹。');
  const inventory = { file: 'platforms/', line: 1, text: '平台说明' };
  for (const doc of [zh, en].filter(available)) {
    const rows = doc.platforms.slice(1).flatMap(([p]) => {
      const links = parts(p, /\[[^\]]+\]\([^)]+\)/g);
      // 旧版表格只有名字。名字和链接分别核对，避免把缺链接误报成缺平台。
      if (!links.length) return names(p);
      return links.map(link => {
        const [, label, file] = link.text.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        const id = identify(label);
        return as(link, id && file === `platforms/${id}.md` ? id : link.text);
      });
    });
    compare('支持的平台与 platforms 目录不同，请核对平台表中的名称和链接', inventory, doc.platforms[0]?.[0] || doc, guides, rows);
    const args = new Map();
    const end = doc.inline.find(p => p.text === '--check')?.line ?? Infinity;
    for (const p of doc.inline.filter(p => p.line < end)) {
      const id = p.text.split(' ')[0];
      if (guides.some(g => g.value === id)) args.set(id, as(p, id));
    }
    compare('安装说明漏列平台，请补上对应的安装参数', inventory, doc.install || doc, guides, [...args.values()]);
  }
  const doctor = doc => parts(doc.prose, /^.+$/gm).find(p => p.line === doc.inline.find(c => c.text === 'node scripts/doctor.mjs')?.line) || missing(doc);
  compare('环境检查列出的平台不同', zh, en, names(doctor(zh)), names(doctor(en)));
  compare('介绍页列出的平台不同', cnPage.footer, enPage.footer, names(cnPage.footer), names(enPage.footer));
  const setup = doc => parts(doc.prose, /^.+$/gm).find(p => p.line === doc.links.find(l => l.text === 'platforms/orca-setup.md')?.line);
  compare('配置向导的平台不同', zh, en, names(setup(zh) || missing(zh)), names(setup(en) || missing(en)));
  const installPlatforms = doc => parts(doc.prose, /^.*\bNode\.js\b.*$/gim)[0] || missing(doc);
  compare('手动安装的平台不同', zh, en, names(installPlatforms(zh)), names(installPlatforms(en)));
  for (const [a, b] of [[zh, en], [cnPage, enPage]]) {
    const note = doc => parts(doc.prose, /^.+$/gm).find(p => p.line > (doc.features.at(-1)?.[0]?.line ?? 0) &&
      p.line < (doc.footer?.line ?? doc.install?.line) && /OpenClaw/i.test(p.text));
    compare('对比表下方提到的平台不同', a, b, names(note(a) || missing(a)), names(note(b) || missing(b)));
    const temporary = doc => parts(doc.prose, /^.+$/gm)
      .find(p => !/^\s*\|/.test(p.text) && /临时|temporary|short.lived|reuse/i.test(p.text) && names(p).length >= 3);
    const x = temporary(a), y = temporary(b);
    compare('临时组队的平台不同', x || a, y || b, names(x || missing(a)), names(y || missing(b)));
  }

  const quantities = new Map([zh, en, cnPage, enPage].map(d => [d, numbers(d.prose)]));
  const lessons = d => quantities.get(d).filter(p => p.value.startsWith('课数='));
  // 只把仓库里的真实目录和普通文件当成链接目标。绝不根据链接打开文件或跟随软链接。
  function entries(dir) {
    if (!dirs.has(dir)) dirs.set(dir, readdirSync(join(root, dir), { withFileTypes: true }));
    return dirs.get(dir);
  }
  function exists(file) {
    let dir = '';
    const path = file.split('/');
    for (const name of path.slice(0, -1)) {
      if (!entries(dir).some(e => e.isDirectory() && e.name === name)) return false;
      dir = posix.join(dir, name);
    }
    return entries(dir).some(e => e.isFile() && e.name === path.at(-1));
  }
  const course = folder('course').filter(e => e.isFile() && /^\d+-.+\.md$/.test(e.name));
  const count = { file: 'course/', line: 1, text: `${course.length} 个课件`, value: `课数=${course.length}` };
  for (const d of documents) {
    compare('教材课数不一致', count, d, [count], lessons(d));
    if (!d.lessons) continue;
    if (d.lessons.length - 1 !== course.length) report('课程表行数与课件数不一致', count, d.lessons[0]?.[0] ?? missing(d));
    for (const [p] of d.lessons.slice(1)) {
      const id = plain(p.text).match(/^\d+/)?.[0];
      const expected = course.find(e => e.name.startsWith(id + '-'));
      if (!expected || !p.text.includes(`course/${expected.name}`)) report('课号和教材链接不符', p, { ...count, text: expected?.name || '找不到这节课' });
    }
  }
  const film = d => quantities.get(d).filter(p => p.value.startsWith('秒=') && p.line === d.links.find(l => l.text.endsWith('#film'))?.line);
  const cnFilm = film(cnPage);
  compare('介绍短片时长不同', zh, cnPage, film(zh), cnFilm);
  compare('README 中的数字或单位不同', zh, en, quantities.get(zh), quantities.get(en));
  compare('介绍页中的数字或单位不同', cnPage, enPage,
    quantities.get(cnPage).filter(p => !cnFilm.includes(p)), quantities.get(enPage));
  compare('插图说明中的数字不同', cnPage, enPage, cnPage.labels.flatMap(numbers), enPage.labels.flatMap(numbers));
  for (const m of js.text.matchAll(/\btext\(\s*(['"`])((?:\\.|(?!\1).)*)\1\s*,\s*(['"`])((?:\\.|(?!\3).)*)\3\s*\)/g)) {
    const a = at(js, m.index, m[2]), b = at(js, m.index + m[0].lastIndexOf(m[4]), m[4]);
    const values = p => [...numbers(p), ...parts(p, /\$\{[^}]+\}/g).map(q => as(q, q.text))];
    compare('演示里的数字不同', a, b, values(a), values(b));
  }

  // 分开核对两项服务，防止一处多写了 Windows，另一处漏写，正好抵消。
  const limits = d => {
    const end = d.footer?.line ?? Infinity;
    const muse = parts(d.prose, /^(?:\s*Meta Muse\s*$|\s*3\. .*Muse)/gmi)[0]?.line ?? end;
    const table = new Set([...d.features, ...(d.platforms || [])].map(([p]) => p.line));
    return requirements(d.prose).filter(p => p.line < end).map(p => {
      const where = table.has(p.line) ? '表格' : p.line < muse ? 'Dot' : 'Muse';
      return as(p, where + ':' + p.value);
    });
  };
  const daily = p => p.value.endsWith('Dot 每日限额');
  compare('介绍页的使用条件不同', cnPage, enPage, limits(cnPage), limits(enPage));
  compare('README 的使用条件不同', zh, en, limits(zh).filter(p => !daily(p)), limits(en).filter(p => !daily(p)));
  // 中文的每日限额写在介绍页，英文 README 也有这条提醒。
  compare('Dot 每日限额不同', cnPage, en, limits(cnPage).filter(daily), limits(en).filter(daily));

  function targets(doc) {
    return doc.links.map(p => {
      let url;
      try { url = decodeURIComponent(p.text.replaceAll('&amp;', '&')); }
      catch { errors.push(`链接编码错误：${show(p)}`); return as(p, p.text); }
      const [path, id] = url.split('#');
      let file;
      if (path.startsWith(blob)) file = path.slice(blob.length);
      else if (path.startsWith(site)) file = 'docs/' + (path.slice(site.length) || 'index.html');
      else if (!/^(?:[a-z][\w+.-]*:|\/\/)/i.test(path)) file = path ? posix.join(posix.dirname(doc.file), path) : doc.file;
      if (!file) return as(p, url);
      const target = documents.find(d => d.file === file);
      if (!unavailable.has(file) && !exists(file)) errors.push(`找不到链接目标：${show(p)}`);
      if (id && target) {
        const ok = target.headings ? target.headings.includes(id) : [...target.text.matchAll(/\sid=["']([^"']+)["']/g)].some(m => m[1] === id);
        if (!ok) errors.push(`找不到 ${file} 的标题或位置：${show(p)}`);
      }
      // 两种语言各自跳到本页相同章节。只有短片始终使用中文地址。
      if (!path && doc.headings) return as(p, `章节 ${doc.headings.indexOf(id)}`);
      if (id === 'demo' && path === (doc === en ? enPage.url : cnPage.url)) return as(p, '本站演示');
      return as(p, url.replace(/^\.\//, ''));
    });
  }
  for (const [a, b] of [[zh, en], [cnPage, enPage]]) compare('链接指向不同', a, b, targets(a), targets(b), true);

  function checkPage(doc, other) {
    const isEn = doc === enPage;
    const title = d => parts(d.head, /<title\b[^>]*>([\s\S]*?)<\/title>/gi, 1);
    const meta = (d, key) => d.meta.filter(t => t.name === 'meta' && t.attr[key.startsWith('og:') ? 'property' : 'name'] === key);
    function need(label, get, valid) {
      const got = get(doc), ref = get(other);
      if (got.length !== 1 || !valid(got[0])) report(`${doc.file} 的${label}有误或缺失`, got[1] ?? got[0] ?? missing(doc.head), ref[0] ?? missing(other.head));
    }
    need('语言标记', d => d.meta.filter(t => t.name === 'html'), t => t.attr.lang === doc.lang);
    need('导航语言切换链接', d => d.switcher, t => t.attr.hreflang === other.lang && t.attr.lang === other.lang && t.attr.href === posix.basename(other.file));
    for (const d of [cnPage, enPage]) {
      need(` hreflang=${d.lang} `, page => page.meta.filter(t => t.name === 'link' && t.attr.rel === 'alternate' && t.attr.hreflang === d.lang), t => t.attr.href === d.url);
    }
    const localized = s => !!s?.trim() && (isEn ? /[a-z]/i.test(s) && !/\p{Script=Han}/u.test(s) : /\p{Script=Han}/u.test(s));
    need('标题', title, t => localized(t.text));
    const image = `share-${isEn ? 'en' : 'zh'}.png`;
    const expected = { description: localized, 'og:type': 'website', 'og:title': localized, 'og:description': localized,
      'og:locale': isEn ? 'en_US' : 'zh_CN', 'og:url': doc.url, 'og:image': site + image, 'og:image:alt': localized,
      'twitter:card': 'summary_large_image' };
    for (const [key, test] of Object.entries(expected)) {
      need(` ${key} `, d => meta(d, key), t => typeof test === 'string' ? t.attr.content === test : test(t.attr.content));
    }
    if (!exists('docs/' + image)) errors.push(`${doc.file} 缺少分享图 docs/${image}`);
  }
  for (const [doc, other] of [[cnPage, enPage], [enPage, cnPage]]) if (available(doc)) checkPage(doc, other);
  return errors;
}

if (import.meta.main ?? (process.argv[1] && existsSync(process.argv[1]) &&
    realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))) {
  const problems = checkLang();
  if (problems.length) {
    for (const problem of problems) console.error(problem);
    console.error(`中英文检查失败：${problems.length} 处问题。`);
    process.exitCode = 1;
  } else console.log('中英文检查通过：README、介绍页、组队演示、教材、链接和分享卡片。');
}
