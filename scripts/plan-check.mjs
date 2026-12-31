#!/usr/bin/env node
// botschool-plan 团队/方案.md。只读方案和本地教材，不访问方案里的链接。
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = realpathSync(fileURLToPath(import.meta.url));
const root = dirname(dirname(script));
const read = file => readFileSync(join(root, file), 'utf8');
const compact = text => text.replace(/\s/g, '').toLowerCase();
const blank = text => !text || /^(?:[-—–_…?.]+|无|暂无|没有|不配|未填|待填|待补充?|待定|未定|待确认|未指定|未分配|未选|未写|待选|待查|未配置|空白?|tbd|tbc|n\/a|none|unknown|unassigned|unspecified|not yet (?:set|chosen)|to be (?:decided|determined|confirmed))$/i.test(text.trim());
const short = text => text.length > 48 ? text.slice(0, 48) + '…' : text;

function plain(line) {
  return line.normalize('NFKC').replace(/^\s*\*\s+/, '- ').replace(/\[([^\[\]]*)\]\([^()]*\)/g, '$1')
    .replace(/[`*]|__([^_]+)__/g, '$1').replace(/^\s*>\s?/, '').trim();
}

function cells(line) {
  const parts = line.split(/(?<!\\)\|/);
  if (!parts[0]) parts.shift();
  if (!parts.at(-1)) parts.pop();
  return parts.map(s => s.replaceAll('\\|', '|').trim());
}

// roles.md 的领导用建队技能本身。清单只取有“来源”列的审核表，后面还有“看过但没收”。
function loadSkills() {
  const names = new Set(['本skill']);
  const dir = 'build-team/role-skills';
  const files = ['build-team/SKILL.md', 'templates/lead-bot-team/SKILL.md'];
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (entry.isDirectory()) files.push(`${dir}/${entry.name}/SKILL.md`);
  }
  for (const file of files) {
    const name = read(file).match(/^name:\s*([^\r\n]+)/m)?.[1];
    if (name) names.add(compact(name));
  }
  let approved = false;
  for (const raw of read('skills-catalog/README.md').split(/\r?\n/)) {
    const row = cells(plain(raw));
    if (row[0] === 'skill') approved = row.includes('来源');
    else if (row.length < 2) approved = false;
    else if (approved && !/^:?-+:?$/.test(row[0])) names.add(compact(row[0]));
  }
  return names;
}

// build-team/SKILL.md 第 0、6 步：只能从开头找主人的回答，不能把下面的模型、
// 人数或“第一周做演示”拼成答案。保留原行号，允许标题和空行。
const headcount = /[\d一二两三四五六七八九十]\s*(?:[个只台]\s*)?(?:bots?|机器人|成员|岗位|人|位|名)|\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)[ -]+(?:bots?|agents?|people|members?|workers?|helpers?|assistants?|teammates?)\b/i;
const decision = /额度|余额|配额|还剩|剩余|主人.{0,6}(?:确认|决定|答|说|选|拍板)|[\d一二两三四五六七八九十](?:%|成)|预算|平衡|均衡|\b(?:quota|balance|budget|allowance|credits?|calls? left|requests? (?:left|remain)|owner(?:['’]s)? (?:decisions?|answers?|choices?|confirmed|chose|said|says?|tells?|approved|agreed))\b|^(?:the )?owner\s*:/i;
const quantity = /\d|[零一二两三四五六七八九十半](?:份|成|次|万|块|个|元|天|小时|百|半|分之)|一小?部[分份]|少量|全部|剩下|一半|半数/;
const amountLabel = /最多|至多|不超过?|上限|封顶|限用|预算|仅用|只用|可用|准用|能用|允许用|用到|预留|留出|[可能只]花|消耗|花到|限额|用量|用掉|(?:每天|本次|这次)限|限在/;
const parallel = /同时|并发|并行/;
// “次”也可以是改稿或校对次数。只有和调用、请求或额度用量连在一起才算。
const budgetUnit = /[\d一二两三四五六七八九十半](?:%|成|元|块|万(?!字|份|行)|美元|小时|分钟|token)|一半|半数|分之|(?:调用|请求|额度|配额|用):?[\d一二两三四五六七八九十百]+次(?:$|就|后|再|即|为止|调用|请求)|[\d一二两三四五六七八九十]次(?:调用|请求)/;
function hasLimit(s) {
  // “最多同时跑 2 人”限制的是人数；同一句也可能另写“合计最多花 8 元”。
  if ((parallel.test(s) || headcount.test(s) || /[\d一二两三四五六七八九十](?:次|份|个|页|张|篇|行)/.test(s)) && !budgetUnit.test(s)) return false;
  return (amountLabel.test(s) && quantity.test(s)) || /(?:本次|这次|用|花):?(?:\d|[一二两三四五六七八九十]成|一半|半数|一小?部分)|全[部都]?(?:可用|能用|用)|都(?:能用|可用)|用光也行|一直用|不限|按需|不设上限|不设限|敞开用/.test(s);
}
function hasBalance(s) {
  if (/还?剩|余额|余量|还有|余下/.test(s) && !/用到剩|用剩下/.test(s)) return true;
  if (/(?:额度|配额).{0,6}(?:核对|确认|没错|无误|充足|够|对的|没问题)|(?:确认|核对)(?:过|了|的)?(?:额度|配额)/.test(s)) return true;
  return !hasLimit(s) && (/(?:额度|配额)/.test(s) && quantity.test(s) || /\d%|[一二两三四五六七八九十]成/.test(s));
}
const preference = /平衡|均衡|折中|折衷|速度优先|优先速度|赶时间|尽快|越快越好|要快|选快|求快|省着|节省|省钱|省点|省额度|要省|选省|省用|(?:^|[:“「])(?:快|省)(?:$|[”」]|优先|一点|模式|为主)/;
const standard = /展示|演示|样[品稿机]|原型|草稿|demo|试用|试跑|内部|内用|自用|自己[人用]|日常|日用|每天用|同事.{0,6}[用看]|可用版|可交付|正式|成品|上线|生产|交[给付]|跑通|能跑|能看|能操作|做到[能可让]|(?:程度|目标):[^?]/;
const onLimit = /(?:用完|耗[尽光完]|花完|用光|见底|不足|不够|超[出额了限]|到顶|触顶|到限|达到|用尽|到线|用到|到量|没了|没额度|到上限|[\d%成次元万]).{0,10}(?:等|换|切|停|请示|重置|再找|通知|不再用)|等.{0,4}重置|停下|暂停|就停|停工|改用|切换/;
// “先问我拿原稿”是开工前要做的事。只接受问到这里为止，或明确询问能否继续。
const askAtLimit = /(?:用完|耗尽|花完|用光|用尽|超了|触顶|到顶|到限|到上限|先|再)(?:了|就|先|再)*问(?:我|主人)?(?:$|[”」.!]|能否|是否|要不要|可不可以|再继续)/;
const suggestedAmount = /(?:按|照|听|采用|跟着)(?:你们?|系统|默认|模型|助手|ai)?的?(?:建议|推荐)|建议(?:最多|用|花|上限)|听你的/;

// 保留英文单词边界。“balance”是余额，“balanced”才是偏好；人数不能充当预算。
function englishAnswers(text) {
  const s = text.toLowerCase().replace(/\s+/g, ' ');
  const parts = s.split(/[;,。/|、]|\.(?=\s|$)/);
  const unknown = /\b(?:balance|quota|credits?)\b.{0,18}\b(?:unknown|unavailable|not known|not visible|not available|cannot be checked)|\b(?:unknown|unavailable|(?:don['’]t|do not) know(?: the| my)?) (?:balance|quota|credits?)\b/.test(s);
  // 数额、单位和“还剩”可以换序或相隔几个词，但不能从另一句的花费上限借数字。
  const funds = /[%$€£¥]|\b(?:quota|allowance|balance|credits?|calls?|requests?|tokens?|hours?|dollars?|budget)\b/;
  const balance = parts.some(p => {
    if (/\b(?:(?:quota|balance) (?:is )?(?:correct|confirmed|checked|verified|enough)|(?:checked|confirmed|verified) (?:the )?(?:quota|balance))\b/.test(p)) return true;
    if (!/\d|\b(?:half|quarter|third|full|plenty)\b/.test(p) || !funds.test(p)) return false;
    if (/\b(?:use|spend|take|cap|limit)\b.{0,24}\b(?:of|from) (?:the |our )?remaining\b/.test(p)) return false;
    return /\b(?:left|remain(?:s|ing)?|available|unused|still (?:have|got)|have|has|got|balance)\b/.test(p)
      || /\bquota(?: is)?\s*[:=]?\s*[$€£¥]?\d/.test(p);
  });
  const preference = /\b(?:fast(?:est)?|speed|quickly|balanced|prefer balance|(?:preference|priority|pace):\s*balance|save|savings?|frugal|economy|economical|thrifty|cheap(?:est)?|conserve|low[- ]cost|costs? (?:down|low)|cost[- ](?:first|saving|effective)|minimi[sz]e (?:cost|spending))\b/.test(s)
    && !/\b(?:default(?: to)? balanced|balanced by default|(?:fast|speed)\s*(?:[,/]|or)\s*balanced)\b/.test(s);
  const standard = /\b(?:demo|demonstration|prototype|mockup|preview|draft|proof of concept|internal|in[- ]house|daily use|everyday use|use every day|production|deliverable|(?:formal|final|full|client) delivery|ship(?:pable)?|ready to (?:ship|release|launch|publish)|final release|live launch|pilot)\b/.test(s)
    || /\b(?:show|present|hand|deliver|give|send|usable|ready|use)\b[^;,.]{0,36}\b(?:to|by|for)\b[^;,.]{0,24}\b(?:clients?|customers?|team|staff|users?|public|colleagues?|management|boss|board)\b/.test(s)
    || /\b(?:deliver|send|hand|give) (?:it )?to\s*:?\s*(?:[\w'-]+ ){0,3}(?:managers?|owners?|me)\b/.test(s)
    || /\b(?:staff|team|colleagues?|customers?|users?) (?:can |will |to )?use\b/.test(s);
  const stop = /\b(?:stop|pause|ask (?:first|again)|wait (?:for|until|till)|switch (?:to|providers?|models?|accounts?|vendors?)|change providers?|check (?:back )?with (?:me|the owner))\b/.test(s)
    || parts.some(p => /\bask (?:me|the owner)(?:\s*$| (?:again|before (?:continuing|going on)|at the limit|whether|if|for (?:permission|approval|more (?:quota|credits?)))\b)/.test(p));
  const people = /\b(?:bots?|agents?|people|members?|workers?|helpers?|sessions?|assistants?|concurren\w*|parallel|at once|at a time|simultaneously)\b/;
  const all = parts.some(p => !people.test(p) && /\b(?:use (?:it )?all|use (?:the )?(?:full|entire) quota|unlimited|no (?:spending |usage )?limit|use until (?:empty|exhausted))\b/.test(p));
  // 数字必须紧跟花费说法，还得有合适的单位，不能把 use 2 files 当成花费。
  const capLabel = /\b(?:use|spend|take|consume|set aside|allocate|allow(?:ed|ance)?|budget|spending|usage|cap(?:ped)?|limit|up to|at most|max(?:imum)?|no more than)\b(?: (?:up to|no more than|at most|only|a maximum of|(?:limit|cap)(?: of)?|of|is|at|to|for this (?:run|task)))?\s*[:=]?\s*/g;
  const amount = /^(?:[$€£¥]\s*\d|\d+(?:\.\d+)?\s*(?:%|(?:credits?|calls?|tokens?|requests?|dollars?|hours?|usd|eur|gbp)\b)|half(?:\s*$| of (?:the |our )?(?:quota|budget|credits?)\b))/;
  const clauses = parts.flatMap(p => p.split(/\s+(?:and|but)\s+(?=(?:spend|use|allocate|budget|limit|cap)\b)/));
  const capped = clauses.some((part, i) => {
    if (/\b(?:suggested|recommended|suggestion|recommendation|as you (?:suggest|recommend))\b/.test(part)
        || /\bas (?:suggested|recommended)\s*$/.test(clauses[i - 1] ?? '')) return false;
    for (const m of part.matchAll(capLabel)) {
      const value = part.slice(m.index + m[0].length);
      if (amount.test(value) || (/^(?:budget|allowance|spending|limit|cap)\b/.test(m[0]) && /^\d+(?:\.\d+)?\s*$/.test(value))) return true;
    }
    return false;
  });
  const useAll = /\bowner\b/.test(s) && /\bfree (?:tier|model|quota|credits?)\b/.test(s) && all && stop;
  const emptyBalance = /\b(?:balance|quota)\s*[:=]?\s*(?:tbd|tbc|pending|[?_]+|[,;]|$)/.test(s) && !balance && !unknown && !useAll;
  const pending = /\b(?:not (?:yet )?(?:confirmed|asked|answered|checked)|waiting for (?:the )?owner|pending (?:owner|confirmation)|no (?:reply|answer)|tbd|tbc|whatever)\b|\?/.test(s);
  return { unknown, balance, preference, standard, limit: all || capped, capped, stop, useAll, emptyBalance, pending };
}

// 一项决定可以拆成几行，例如把上限和用完后的做法分开写。
const answerLabel = /^(?:余额|剩余|还剩|额度|配额|偏好|优先|程度|交付|用完|耗尽|上限|预算|本次上限|可用额度|(?:owner['’]s |remaining )?(?:quota|balance|credits?|calls? left|requests? left|(?:cost |speed )?preference|priority|pace|target|delivery|deliver to|goal|quality|budget|limit|usage|spending|allowance|cap|at the (?:limit|cap)|when|if)\b)/i;
const directAnswer = /^(?:选[快省]|平衡|均衡|演示|内部|正式|最多|只用|停下|等重置|[$€£¥]?\d+\s*(?:%|credits?\b|calls?\b|requests?\b|tokens?\b|left\b)|(?:fast|balanced|save|prefer|favor|speed|low[- ]cost|(?:a |an )?(?:working )?(?:demo|prototype|draft|internal|pilot)|use|spend|up to|(?:then )?(?:stop|pause|wait|switch))\b)/i;

// 只收开头的连续回答。遇到团队人数、岗位、表格或一段普通叙述就停止。
function openingAnswers(lines, first) {
  const answers = [lines[first].text];
  if (answers[0].includes('|') || (headcount.test(answers[0]) && !decision.test(answers[0]))) return answers[0];
  for (let i = first + 1; i < lines.length; i++) {
    const { text } = lines[i];
    if (!text) continue;
    if (text.includes('|') || headcount.test(text) || /^#/.test(text)) break;
    const part = text.replace(/^(?:[-+•]|\d+[.)、])\s*/, '');
    const label = part.match(/^([^:;,]{1,40}):/)?.[1].trim();
    const field = label && column(label);
    // “发信前先问”跟额度无关，但同一列表后面可能还有预算或交付目标。
    if (field === 'danger' && part !== text) continue;
    if (field && !/^limit$/i.test(label)) break;
    const unlabeled = !label && part !== text && (/^[1-4][.)、]/.test(text) || directAnswer.test(part));
    if (!unlabeled && !answerLabel.test(part)) break;
    // “交付给：”本身含有“交付”，不能拿空标签当答案。
    answers.push(part.replace(/^交付(?:给|标准|目标)?\s*:\s*/, ''));
  }
  return answers.join('; ');
}

function checkDecision(lines, { error, warn, say }) {
  const opening = lines.findIndex(({ text }) => text && (!/^#+\s|(?:团队方案|建队方案|分工表|^team (?:plan|proposal))[:：]?$/i.test(text) || decision.test(text) || headcount.test(text))
    && !/^(?:目标|为什么需要.{0,10}团队|goal|why (?:a |this )?team):/i.test(text));
  if (opening === -1) return error(1, '方案还是空的。先问清主人的四个决定，再写人数和岗位。', 'The plan is empty. Ask the owner for the four decisions before assigning roles.');
  // 前言可能也提到余额。只接收表格、人数之前明确署名的决定，仍按同一套规则核对。
  let first = opening;
  for (let i = opening; i < lines.length; i++) {
    const t = lines[i].text;
    if (/^#*\s*(?:主人(?:的)?(?:决定|确认|拍板)|(?:the )?owner(?:['’]s)? (?:decisions?|confirmed|said))/i.test(t)) { first = i; break; }
    if (t.includes('|') || headcount.test(t) || (decision.test(t) && !/^(?:说明|前言|备注|note|background):/i.test(t))) break;
  }
  const { line } = lines[first];
  const text = openingAnswers(lines, first);
  const s = compact(text);
  const fix = '请先向主人问清剩余额度、快/平衡/省、做到什么程度、能用多少及用完怎么办，写在第一行，再定人数。';
  const ask = 'Ask the owner about remaining quota, speed or savings, the delivery goal, how much to use and what to do at the limit. Put the answers at the start of the plan.';
  if (!decision.test(text) && !decision.test(s)) {
    if (headcount.test(text) || s.includes('|') || /还没问|没答|未确认|未询问|直接开工/.test(s)) {
      error(line, '开头没写主人的决定。' + fix, 'The owner’s decisions are missing. ' + ask);
    } else {
      warn(line, '没认出开头的四个决定。' + fix, 'I could not find the owner’s four decisions. ' + ask);
    }
    return;
  }

  const en = englishAnswers(text);
  const parts = s.split(/[;,。/|、]/).filter(Boolean);
  const unknown = en.unknown || /(?:余额|查|额度|剩余|配额).{0,5}(?:不到|不出|不清楚|不知道|不明|未知|不详|不可见|看不到)|(?:不知道|查不到|不清楚|看不到)(?:剩余)?(?:余额|额度|配额)|查无余额/.test(s);
  const stop = en.stop || (parts.some(p => onLimit.test(p) || askAtLimit.test(p)) && !/用完怎么办/.test(s));
  // 主人明确允许把免费额度用到耗尽，也给出了停在哪条线。单写“免费”不够。
  const useAll = /主人.{0,5}(?:决定|确认|说|拍板)/.test(s) && /免费(?:模型|额度|版)/.test(s)
    && /一直用|全部可用|全用/.test(s) && /(?:用完|用尽|耗尽|用光).{0,4}停/.test(s);

  // 余额查不到时，建议里的数字、“按需”或“不限”都不能替主人定上限。
  // 排版建议和主人另定的花费上限可能在同一行，按小句判断建议指向什么。
  const limit = unknown
    ? useAll || en.useAll || en.capped || parts.some((p, i) => hasLimit(p) && budgetUnit.test(p)
      && !suggestedAmount.test(p) && !/(?:按|照)(?:你的?)?(?:建议|推荐)$/.test(parts[i - 1] ?? ''))
    : en.limit || parts.some(hasLimit);
  const needsStop = unknown && !(limit && stop);
  const missing = [];
  const emptyBalance = en.emptyBalance || /(?:余额|剩余(?:额度)?|配额|额度):?(?:待确认|待定|待填|_+|没核对|未核对|未确认|[?])/.test(s)
    || parts.some(p => /(?:余额|剩余(?:额度)?|配额|额度):$/.test(p));
  const confirmed = unknown ? limit && stop : en.balance || en.useAll || useAll || parts.some(p => !/^[a-z]/.test(p) && hasBalance(p));
  if (emptyBalance || !confirmed) missing.push(say('核对后的剩余额度', 'confirmed remaining quota'));
  if (!(en.preference || parts.some(p => preference.test(p))) || /快[、/或还是,]+平衡|平衡[、/或还是,]+省|默认[选按用]?平衡|随便|待选/.test(s)) missing.push(say('选快、平衡还是省', 'whether to prioritize speed, balance or savings'));
  if (!(en.standard || standard.test(s)) || /做到什么程度|(?:程度|目标):?(?:待定|待填|_+)/.test(s)) missing.push(say('做到什么程度', 'the delivery goal'));
  if (!limit) missing.push(say('这次额度能用多少', 'how much quota to use'));
  if (!stop) missing.push(say('用完后等重置、换一家还是停下问', 'what to do at the limit: wait, switch or stop and ask'));
  const pending = en.pending || /没问(?!题)|未询问|没答|未答|未回复|没回复|等主人确认|主人.{0,3}(?:未确认|待确认)|待主人|未核实|尚未核对|未核对|未问过|对吗\?|是否正确\?|能用多少\?|用完.{0,10}还是.{0,10}\?/.test(s);
  if (!missing.length && !pending) {
    if (first !== opening) warn(line, `主人的决定写在第 ${line} 行，请挪到第一行。`, `Move the owner’s decisions from line ${line} to the first line.`);
    return;
  }
  const continued = lines.slice(first + 1, first + 6).some(l => !l.text.includes('|') && /(?:额度|偏好|程度|用完|交付标准|上限)[:：]|^[1-4][.、]/.test(l.text));
  const explicit = /待填|待定|待确认|随便|未确认|默认[选按用]?平衡|__|用完怎么办|快[、/]平衡|没问过|没答|未核对|对吗\?/.test(s)
    || /\b(?:not (?:yet )?(?:asked|confirmed|answered)|balanced by default|default(?: to)? balanced|(?:fast|speed)\s*[/,]\s*balanced\s*[/,])/i.test(text);
  // 四个回答常用分号、斜线分隔。多出的自由表述可能就是未识别的回答。
  const unrecognized = parts.some(p => ![preference, standard, onLimit, askAtLimit, parallel].some(re => re.test(p)) && !hasBalance(p) && !hasLimit(p));
  // 明说没有问、尚未选，或中文逐项作答时确实少了一整项，才判错。自由表述认不全只提醒。
  const structured = /[\u4e00-\u9fff]/.test(s) && !/[a-z]{3,}/i.test(s.replace(/bots?|demo|tokens?/g, ''));
  // 明说把未经核对的结果直接当作确认，仍按原规则报错；上限拿不准时只提醒。
  const blindConfirmation = /你查到的就对|你查到的就是对的/.test(s);
  const certain = explicit || (structured && !continued && (needsStop ? blindConfirmation : !unrecognized));
  const what = missing.length ? say(`：${missing.join('、')}`, `: ${missing.join('; ')}`) : '';
  if (certain) error(line, `主人的决定还没写齐${what}。请先问清并写在第一行，再定人数。`, `The owner’s decisions are incomplete${what}. Confirm these answers on the first line before choosing a team size.`);
  else if (needsStop) warn(line, `余额不清楚，请主人确认还剩多少，或说清这次用到哪里停。请核对${what}。`, `The remaining quota is unknown. Ask the owner to confirm it or set a limit and say what to do when it is reached. Please check${what}.`);
  else warn(line, `开头没认全主人的决定${what}。请核对并把回答写在一起。`, `Please check the owner’s decisions${what}. I could not confirm these details from the opening.`);
}

// 分工表、岗位表和 models.md 的表可能在同一页，不能用固定列号。
const columns = {
  name: /^(?:名字|姓名|名称|人名|成员|成员名|人员|队员|机器人|代号|bot(?:名[字称]?)?|机器人名|岗位名称|岗位名|角色名|名字\(bot\)|bot\(名字\)|bot[(/]岗位\)?|成员\(bot\))$/,
  role: /^(?:岗位|角色|职位|工种|分工角色|岗位[(/](?:名字|bot|角色|编制)\)?)$/,
  writer: /^(?:谁做|谁写|谁负责|谁来做|做的人|写的人|执行人|执行者|负责人|实现人|开发者|作者|编写人|撰写人|实施人)$/,
  drafter: /^(?:谁起草|起草人|起草者)$/,
  danger: /^(?:危险操作|高风险操作|不可撤销的操作)$/,
  duty: /^(?:(?:主要)?负责(?:什么|内容|事项|的活|的事)?|主责(?:与交付物)?|职责|职责范围|主要职责|主要工作|工作内容|工作职责|岗位职责|分工|任务|做什么|干什么|干的活|要做的事|活)$/,
  edit: /^(?:(?:能|可以?|允许)(?:改动?|修改|变更|编辑|写入?)(?:的)?(?:哪里|哪儿|什么|哪些|范围|区域|文件|目录|路径|位置)|修改范围|变更范围|写入范围|权限范围)/,
  guard: /^(?:不许|不能|不准|禁止|别|不碰|不做|不可|不该|边界|红线|禁区|限制)/,
  reviewer: /^(?:(?:由|让|交给)?谁(?:来|负责)?(?:验(?:收)?|查|审(?:核|查)?|复核|复查|检查|把关|评审|测试)(?:它|他|的|我|结果|工作)?|(?:验收|检查|审查|审核|复核|复查|把关|评审|审稿|验证|验)(?:人|者|方|岗|人员|负责人|bot|角色)?|验收的是谁|验收人是谁|查的人|验的人)$/,
  // 先匹配 Model reason 等完整表头，再匹配 Model 开头的模型列。
  reason: /^(?:为什么|理由|原因|选择理由|选型理由)/,
  model: /^(?:用什么|用哪个|使用的?|首选|选用|主用|推荐|所用|用的?|实际|主)?(?:模型|型号)/,
  skill: /^(?:已装|必装|用什么|使用的?|选用|所用|用的?|配的?|配备|要装|安装的?|需要的?)?(?:技能|skills?)/,
  routine: /^(?:最?常做|日常|常见任务|高频)/,
  grade: /^(?:级别|评级|难度|等级|任务级别)$/,
  backup: /^(?:谁顶|谁替|替补|备选|备用|后备|顶替|替代)/,
  adjust: /升档|降档|升降|升降级/,
};
const englishColumns = {
  name: /^(?:name(?: ?\(bot\))?|(?:bot|agent|member|team member|person|helper|teammate|assistant|worker)(?: name)?|bot ?[(/] ?(?:name|role)\)?)$/,
  role: /^(?:role|position|job title|role name|role ?[(/] ?(?:name|bot)\)?)$/,
  writer: /^(?:who(?: (?:does(?: it| the work)?|writes(?: it)?|implements|executes|is responsible))?|who['’]s responsible|person in charge|written by|done by|assigned to|assignee|writer|doer|implementer|executor|author|(?:task )?owner)$/,
  drafter: /^(?:drafted by|drafter|who drafts(?: it)?|proposer)$/,
  danger: /^(?:dangerous|risky|high[- ]risk|irreversible) (?:action|operation|task)s?$/,
  duty: /^(?:(?:main |key |primary )?(?:responsibilit(?:y|ies)|dut(?:y|ies)|tasks?|work|deliverables?|assignment|jobs?)|job description|responsible for|what|what (?:they|it|you)(?:['’]ll| will)? (?:do(?:es)?|owns?|handles?|delivers?)|what to do|does what|does|scope|owns|handles|output)(?: (?:and|&|\/) deliverables?)?$/,
  guard: /^(?:(?:what (?:they |it )?)?(?:must not|mustn['’]t|never|cannot|can['’]t|do not|don['’]t|not to|must avoid)|off[- ]limits|hands off|outside (?:of )?scope|out of (?:scope|bounds)|boundar(?:y|ies)|restrictions?|limits?|forbidden|guardrails?|no[- ]go|avoid|exclusions?)\b/,
  reviewer: /^(?:who (?:reviews?|checks?|verifies|accepts?|approves?|signs off)(?: .*)?|review(?:er|ed by| by)?|checked by|checker|verifier|verified by|accepted by|acceptance(?: by| reviewer)?|approved by|approver|sign[- ]off(?: by)?|signed off by|(?:final|peer) reviewer)$/,
  edit: /^(?:(?:(?:what|where|files?|folders?|paths?|directories) (?:they |it )?)?(?:can|may|allowed to) (?:edit|change|modify|write)|(?:editable|writable|allowed) (?:files?|folders?|paths?|directories|changes?|scope)|(?:edit|write|change) (?:scope|access|permissions?)|edits allowed)\b/,
  model: /^(?:(?:main|preferred|first[- ]choice|chosen|primary|recommended|default|assigned) )?(?:model|llm)\b/,
  skill: /^(?:(?:required|installed|assigned|needed|core|their) )?skills?\b/,
  routine: /^(?:most common|common|frequent|typical|usual|everyday|regular|routine|daily|recurring|most frequent) (?:work|tasks?|duties|jobs?|activities)\b/,
  grade: /^(?:(?:task|difficulty|risk) )?(?:grade|rating|level|difficulty|class|score)$/,
  reason: /^(?:reason(?:s|ing)?(?: for .+)?|why(?: .+)?|rationale|justification|model (?:rationale|justification|(?:choice )?reasons?))$/,
  backup: /^(?:backup|back[- ]up|fallback|plan b|alternat(?:e|ive) model|stand[- ]in|substitute|replacement|if unavailable|who (?:fills in|takes over|backs (?:it |them )?up))\b/,
  adjust: /\b(?:upgrade|downgrade|scale up|scale down|when to switch|adjustments?|escalation)\b/,
};
function column(text) {
  const key = compact(text).replace(/^ai员工$/, '成员').replace(/^ai(?=岗位|角色|成员|机器人)/, '').replace(/[?:]+$/, '');
  const en = text.trim().toLowerCase().replace(/\s+/g, ' ').replace(/[?:]+$/, '').replace(/^ai /, '');
  return Object.keys(columns).find(k => columns[k].test(key) || englishColumns[k].test(en));
}

function tablesIn(lines, warn) {
  const tables = [];
  let table;
  for (const { line, text } of lines) {
    if (!text.includes('|')) {
      table = null;
      continue;
    }
    const parts = cells(text);
    if (parts.length && parts.every(p => /^:?-+:?$/.test(p))) continue;
    const keys = parts.map(column);
    const has = key => keys.includes(key);
    // “负责人 + 做什么”也常见于进度表，单有负责人不能证明在分配岗位。
    const person = has('name') || has('role') || (has('writer') && (has('model') || has('skill') || has('guard')));
    let kind;
    if (has('writer') && ((has('danger') && has('drafter')) || (has('reviewer') && !has('model') && !has('skill') && !has('guard')))) kind = 'tasks';
    else if (person && (has('routine') || has('grade') || has('adjust') || has('backup')) && !has('skill') && !has('reviewer')) kind = 'models';
    else if (person && has('skill') && parts.some(p => /来源和版本|source (?:and|&) version/i.test(p)) && !has('duty')) kind = 'register';
    else if (person && (has('skill') || has('duty') || has('guard') || has('model') || has('reviewer'))
      && !parts.some(p => /^(?:阶段|进度|里程碑|硬里程碑|人类岗位|真人岗位|phase|milestone|progress|humanrole)$/.test(compact(p)))) kind = 'roles';
    if (kind && (!table || /^\|?\s*:?-+\s*:?\s*\|/.test(lines[line]?.text))) {
      // Who 在任务表里是执行人，在岗位表里和 Name 一样可以跟 Role 并列。
      if (kind === 'roles' && has('writer') && !has('name')) keys[keys.indexOf('writer')] = 'name';
      table = {
        kind, line, keys, rows: [], bare: !text.startsWith('|') && !text.endsWith('|'),
        mixed: /工具|\btools?\b/i.test(parts[keys.indexOf('skill')]),
      };
      tables.push(table);
    } else if (table) {
      // 无外框的表格里，“甲 | 乙 | ”的末格留空。只有一端有竖线时才能判断空在哪边。
      if (table.bare && parts.length === table.keys.length - 1 && text.startsWith('|') !== text.endsWith('|')) {
        if (text.startsWith('|')) parts.unshift('');
        else parts.push('');
      }
      if (parts.length !== table.keys.length) {
        warn(line, '这一行的格数和表头对不上，请检查竖线和空格子。这一行没法逐项检查。', 'This row has a different number of cells from the header. Check the pipes and empty cells. I skipped this row.');
        continue;
      }
      const row = { line };
      table.keys.forEach((key, i) => { if (key && !(key in row)) row[key] = parts[i]; });
      if (table.mixed) row.skill = row.skill.split(';')[0];
      table.rows.push(row);
    }
  }
  return tables;
}

// 也有人把 templates/岗位说明.md 逐份贴进方案。只认明确标出的字段，
// 例如「## 阿青」下一行的「- **用什么模型**：…」。各项仍指回自己的行。
function cardsIn(lines) {
  const cards = [];
  let card;
  function start(name, line) {
    card = { name, line, fields: {} };
    cards.push(card);
  }
  for (const { line, text } of lines) {
    if (text.includes('|')) {
      card = null;
      continue;
    }
    const heading = text.match(/^#+\s+(.+?)\s*#*$/);
    if (heading) {
      start(heading[1].replace(/^(?:岗位|名字|角色|bot|agent|name|role):\s*/i, ''), line);
      continue;
    }
    // 不带标题的列表也能逐人写字段。仅当下一行确实是岗位字段时才把列表项当名字。
    const person = text.match(/^(?:[-+]|\d+[.)、])\s+([^:;,]{1,48}):?$/);
    const next = lines[line]?.text.match(/^[-+]?\s*([^:;,]{1,32}):/);
    if (person && !column(person[1]) && next && column(next[1])) {
      start(person[1], line);
      continue;
    }
    let content = text.replace(/^(?:[-+]|\d+[.、])\s*/, '');
    const prefix = content.match(/^([^:;,]{1,32}):\s*([^:;,]{1,32}):/);
    if (prefix && !column(prefix[1]) && column(prefix[2])) {
      start(prefix[1], line);
      content = content.slice(prefix[1].length + 1);
    }
    for (const field of content.split(/[;。]|,(?=\s*[^,;:]{1,32}:)/)) {
      const colon = field.indexOf(':');
      if (colon < 0) continue;
      const key = column(field.slice(0, colon));
      const value = field.slice(colon + 1).trim();
      if (key === 'name' || key === 'role' || key === 'writer') start(value, line);
      else if (card && key && !(key in card)) {
        card[key] = value;
        card.fields[key] = line;
      }
    }
  }
  return cards.filter(c => Object.keys(c.fields).length >= 2 && ('duty' in c || 'reviewer' in c))
    .map(row => ({ kind: 'roles', line: row.line, keys: Object.keys(row.fields), rows: [row] }));
}

const memberName = row => row.name || row.role || row.writer || '';
const withoutNote = name => name.replace(/\([^()]*\)$/, '');
const lineOf = (row, field) => row.fields?.[field] ?? row.line;

function people(text, members) {
  return compact(text.replace(/\s+and\s+/gi, ',')).split(/[,、;+/&]|<br\/?>/)
    .map(name => name.replace(/^@/, '')).filter(name => !blank(name))
    .flatMap(name => {
      // “和”也可能是名字的一部分。只拆能在岗位表里逐个对上的名字。
      if (members.has(name)) return name;
      const group = name.split(/[和与及]/);
      return group.every(n => members.has(n)) ? group : name;
    });
}

function checkReview(row, members, { error, warn }) {
  const writer = row.writer || row.name || row.role;
  if (blank(writer)) return;
  const names = new Set(people(writer, members));
  if (!blank(row.danger) && !/^(?:否|不是|不涉及|no|false)$/i.test(row.danger) && row.drafter
      && people(row.drafter, members).some(n => names.has(n))) {
    error(row.line, '起草危险操作的人不能自己执行。请换一个人按批准的内容执行。', 'The person who drafted this risky action cannot carry it out. Ask someone else to follow the approved steps.');
  }
  if (blank(row.reviewer)) return;
  const line = lineOf(row, 'reviewer');
  const reviewers = people(row.reviewer, members).filter(n => !/(?:\((?:仅|只)?自[测检查]\)|自[测检查]|self-?(?:check|test)(?:only)?\)?)$/.test(n));
  if (!reviewers.length) {
    warn(line, `请核对谁来验收“${short(writer)}”的活。自测后还要另一个人验收。`, `Who reviews the work by ${short(writer)}? A self-check still needs a separate reviewer.`);
    return;
  }
  const bare = new Set([...names].map(withoutNote));
  let unclear = false;
  const same = reviewers.some(name => {
    const id = name.replace(/^(?:交给|由)/, '').replace(/(?:负责)?(?:验收|复核|审查|检查|终验|把关)$/, '');
    const base = withoutNote(id);
    if (names.has(name) || names.has(id) || name === '自验收'
        || /^(?:本人|自己|自行|自验|自审|本岗|本人自验|自己验|同一人|开发者?本人|同一bot|自我|自己来|本人来|self|self-review|myself|themselves|itself|sameperson|samebot|sameaswriter)$/.test(base)) return true;
    if (!names.has(base) && !bare.has(id)) return false;
    // 只在去掉括注后才同名，且另有同岗成员，不能断言是本人。
    if (![...members].some(n => !names.has(n) && withoutNote(n) === base)) return true;
    unclear = true;
    return false;
  });
  if (same) error(line, `“${short(writer)}”不能验收自己的活。请换另一个人验收。`, `${short(writer)} cannot review their own work. Choose another reviewer.`);
  else if (unclear) warn(line, `有多人同岗，请写清谁来验收“${short(writer)}”的活。`, `Several people share this role. Name the reviewer for ${short(writer)}.`);
}

// 技能可能单列在表后。只接收技能章节中与岗位全名对得上的小标题和带说明的条目。
function readSkillLists(lines, roles) {
  const byName = new Map(roles.filter(t => !t.keys.includes('skill')).flatMap(t => t.rows.map(r => [compact(memberName(r)), r])));
  if (!byName.size) return;
  let section, row;
  for (const { line, text } of lines) {
    if (!text) continue;
    if (/^#+\s/.test(text)) section = /技能|skills?/i.test(text);
    if (!section) continue;
    const item = text.match(/^[-+]\s*([^:]+):/);
    if (!item) row = byName.get(compact(text.replace(/^\d+[.、]\s*/, '')));
    else if (row) {
      row.list ??= { line, names: new Set() };
      row.list.names.add(item[1].trim());
    }
  }
}

const pendingSkill = /(?:待验证|\b(?:pending (?:verification|validation|review)|(?:verification|validation) pending|to be (?:verified|validated)|unverified|needs? (?:verification|validation)|not yet verified)\b)/i;
const skillLabels = new RegExp(`\\[?${pendingSkill.source}\\]?:?`, 'gi');
function checkSkills(row, who, known, sources, { error, warn, english }) {
  if (row.list) {
    const { names, line } = row.list;
    if (names.size <= 3) return;
    const clear = [...names].filter(n => /技能$|\bskill$/i.test(n)).length > 3;
    (clear ? error : warn)(line, `“${who}”${clear ? '列了' : '可能列了'} ${names.size} 个技能。请核对后只留 1 到 3 个。`, `${who} ${clear ? 'has' : 'may have'} ${names.size} skills. Keep 1 to 3.`);
    return;
  }
  const line = lineOf(row, 'skill');
  const shared = row.skill.match(/^(?:共享\s*\d+\s*个|\d+ shared(?: skills?)?|shared \d+(?: skills?)?)\s*\+\s*/i);
  const list = row.skill.slice(shared?.[0].length ?? 0).replace(/\([^()]*\)/g, '').replace(/<br\s*\/?>/gi, ',')
    .replace(/(?:build-team\/)?role-skills\/|\/SKILL\.md/gi, '').replace(/本\s+skill/gi, '本skill')
    .replace(skillLabels, '').replace(/\s+[–—-](?=\s*[,;/+&]|\s*$)/g, '')
    .replace(/\s+and\s+/gi, ',').trim();
  const names = new Map();
  for (const item of list.split(/[、,;/+|&]+|(?<=[\w-])(?:\s*[和与及]\s*|\s+)(?=[\w-])/)) {
    const name = item.trim();
    if (name) names.set(name.toLowerCase(), name);
  }
  if (blank(list) || !names.size) {
    error(line, `请给“${who}”写明 1 到 3 个技能名。自写的请标“待验证”。`, `List 1 to 3 skills for ${who}. Mark custom skills as “pending verification”.`);
    return;
  }
  const unknown = [...names.values()].filter(name => !known.has(compact(name)));
  const count = names.size + (shared ? Number(shared[0].match(/\d+/)[0]) : 0);
  if (count > 3) {
    // 两个明确的技能名二选一，占一个名额；带说明的长句不算确定项。
    const uncertain = unknown.filter(n => /\s|:|或/.test(n) && !/^[\w-]+或[\w-]+$/.test(n));
    // 技能名常常只是并排列出。只有出现连贯的说明（例如 check the dates）才降低把握。
    const prose = unknown.length && /\b[a-z]+\s+(?:a|an|the|to|for|of|with|on|in|from|that)\s+[a-z]+\b/i.test(list);
    const report = !prose && count - uncertain.length > 3 ? error : warn;
    const sourceNote = unknown.length ? ` Check the sources of unlisted skills: ${short(unknown.join(', '))}.` : '';
    report(line, `“${who}”列了 ${count} 个技能。请只留这次最需要的 1 到 3 个。`, `${who} ${prose ? 'may have' : 'has'} ${count} skills. Keep the 1 to 3 most useful ones.${sourceNote}`);
    if (english) return; // 同一行的来源提示已经并入数量提示。
  }
  if (unknown.length) sources.push({ line, unknown, marked: pendingSkill.test(row.skill) });
}

const modelFix = '请写能用的模型；没查到型号就写档次并标“型号待定”。';
const modelHelp = 'Name an available model. If you cannot confirm one yet, give the tier and add “model TBD”.';
function checkModel(row, who, error, warn) {
  const line = lineOf(row, 'model');
  const model = row.model.replace(/\s*[,;]\s*(?:low|default|medium|high)(?: effort)?$/i, '');
  if (blank(model) || /^(?:(?:模型|型号)(?:待定|待查|未定|未知)|model (?:tbd|tbc|unknown|pending)|pending|not set)$/i.test(model)) {
    error(line, `“${who}”缺模型。${modelFix}`, `${who} has no model. ${modelHelp}`);
  } else if (/^(?:便宜|中|中档|贵|低档|高档|中到贵|(?:cheap|expensive|low|mid|medium|high|premium|budget)(?:[- ]tier)?)$/i.test(model)) {
    warn(line, `“${who}”只写了档次。${modelFix}`, `${who} has only a model tier. ${modelHelp}`);
  }
}

function checkModels(models, { error, warn, say }) {
  const assigned = new Set();
  for (const table of models) {
    if (!table.keys.includes('model') || !table.rows.length) {
      warn(table.line, '这张表里没读到具体的模型安排。请按岗位写明首选模型和思考强度。', 'I could not find model assignments here. Give each role a preferred model and reasoning effort.');
      continue;
    }
    for (const row of table.rows) {
      const who = memberName(row);
      if (blank(who)) {
        warn(row.line, '请写清这一行给哪个岗位选模型。', 'Name the role this model is for.');
        continue;
      }
      checkModel(row, short(who), error, warn);
      assigned.add(compact(who));
      const missing = [];
      if (blank(row.reason) || /^(?:便宜|贵|cheap|expensive|low cost|price)$/i.test(row.reason)) missing.push(say('选这个模型的具体理由', 'the reason this model fits the work'));
      if (blank(row.backup)) missing.push(say('首选模型暂时用不了时谁来顶替，或是否停下等', 'a backup or whether to wait if the model is unavailable'));
      if (missing.length) warn(row.line, `“${short(who)}”：请写清${missing.join('，以及')}。`, `${short(who)}: specify ${missing.join(' and ')}.`);
    }
  }
  return assigned;
}

function checkRoleHead(table, { warn, say }) {
  const missing = [];
  // 分行写的岗位卡没有表头。表格里“不许碰什么”不能替代允许修改的范围。
  if (!table.rows[0]?.fields && !table.keys.includes('edit')) missing.push(say('能改哪里（只读就写“只读”）', 'what they can edit (or say “read only”)'));
  if (!table.keys.includes('guard')) missing.push(say('不许碰什么', 'what is off limits'));
  if (!table.keys.includes('reviewer')) missing.push(say('谁来验收', 'who reviews the work'));
  if (missing.length) warn(table.line, `请写清每个岗位${missing.join('、')}。`, `For each role, say ${missing.join(' and ')}.`);
}

function checkTables(lines, tables, messages) {
  const { error, warn, say } = messages;
  const known = loadSkills();
  const roles = tables.filter(t => t.kind === 'roles');
  readSkillLists(lines, roles);
  const sources = [];
  const members = new Set(roles.flatMap(t => t.rows.map(r => compact(memberName(r)))).filter(Boolean));
  const models = tables.filter(t => t.kind === 'models');
  const assigned = checkModels(models, messages);
  for (const table of tables) {
    if (table.kind !== 'tasks') continue;
    for (const row of table.rows) {
      if (blank(row.writer)) error(row.line, '请写清这件活由谁做。', 'Name the person doing this task.');
      if ('reviewer' in row && blank(row.reviewer)) error(row.line, '请写清谁来验收这件活。', 'Name the reviewer for this task.');
      checkReview(row, members, messages);
    }
  }
  for (const table of roles) {
    const has = key => table.keys.includes(key);
    checkRoleHead(table, messages);
    if (!table.rows.length) {
      warn(table.line, '岗位表里没读到完整的岗位，请对照表头补齐。', 'The role table has no complete rows. Fill in the cells under each heading.');
      continue;
    }
    const missing = [];
    // 单列 Role 是岗位名；Name 与 Role 并列时，Role 常直接写这个人做什么。
    const duty = has('duty') ? 'duty' : has('name') && has('role') ? 'role' : undefined;
    if (!duty) missing.push(say('负责什么', 'responsibilities'));
    if (!has('model') && !assigned.size) missing.push(say('用什么模型', 'model'));
    if (!has('skill') && table.rows.some(row => !row.list)) missing.push(say('技能名', 'skill names'));
    if (missing.length) {
      // 没认出标题不能证明没写。只有列名明确且整列没有任何模型安排时，才按整项缺失处理。
      const noModels = !has('model') && !assigned.size && !table.keys.includes(undefined) && !table.rows[0].fields;
      const report = noModels && !messages.english ? error : warn;
      report(table.line, `没认出这些岗位信息：${missing.join('、')}。请逐岗写清。`, `Please check these role details: ${missing.join(', ')}. I could not identify them for each role.`);
    }
    for (const row of table.rows) {
      checkReview(row, members, messages);
      const name = duty === 'role' ? row.name : memberName(row);
      if (blank(name)) error(row.line, '请在这一行写上岗位或成员的名字。', 'Add the role or member name to this row.');
      const who = short(name || say('这个岗位', 'this role'));
      if (duty && blank(row[duty])) error(lineOf(row, duty), `请写清“${who}”负责什么、要交什么。`, `Describe what ${who} is responsible for and will deliver.`);
      if (has('reviewer') && blank(row.reviewer)) error(lineOf(row, 'reviewer'), `请写清谁来验收“${who}”的活。`, `Name the reviewer for ${who}.`);
      if (has('edit') && blank(row.edit)) warn(lineOf(row, 'edit'), `请写清“${who}”能改哪里，只读就写“只读”。`, `Say what ${who} can edit, or write “read only”.`);
      if (has('guard') && !row.guard) warn(lineOf(row, 'guard'), `请写清“${who}”不许碰什么。`, `Say what is off limits for ${who}.`);
      if (has('skill') || row.list) checkSkills(row, who, known, sources, messages);
      if (has('model')) checkModel(row, who, error, warn);
      if (has('model') && has('backup') && !models.length) {
        if (blank(row.backup)) warn(lineOf(row, 'backup'), `请给“${who}”写明谁顶替，或是否停下等。`, `${who}: name a backup or say whether to wait.`);
        if (has('reason') && blank(row.reason)) warn(lineOf(row, 'reason'), `请写清“${who}”选这个模型的理由。`, `${who}: explain why this model fits the work.`);
      }
      if (!has('model') && assigned.size && ![row.name, row.role, row.writer].some(n => n && assigned.has(compact(n)))) {
        warn(row.line, `在模型表里没找到“${who}”。请核对两张表的名字。${modelFix}`, `${who} is missing from the model table. Check the names in both tables. ${modelHelp}`);
      }
    }
  }
  if (sources.length) {
    const names = [...new Set(sources.flatMap(s => s.unknown))];
    const note = sources.every(s => s.marked) ? '' : say('自写的请标“待验证”。', ' Mark custom skills as “pending verification”.');
    warn(sources[0].line, `技能“${short(names.join('、'))}”没在本地清单里找到。请主人核对名字和来源。${note}`, `Skills missing from the local list: ${short(names.join(', '))}. Ask the owner to check the names and sources.${note}`);
  }
  if (!roles.length) warn(tables[0]?.line ?? 1, '没认出岗位表。请列出名字、负责什么、不许碰什么、谁验收、模型、技能，方便逐岗检查。', 'I could not find a role table. List names, responsibilities, boundaries, reviewers, models and skills.');
  else if (!models.length) {
    const incomplete = roles.find(t => !t.keys.includes('model') || !t.keys.includes('backup'));
    if (incomplete) warn(incomplete.line, '没认出模型表。请按 models.md 补上常做的活、级别、模型和强度、理由、谁顶替和升降档条件。', 'Please check the model assignments and backups. You can include them with each role or in a separate table.');
  }
}

function readLines(markdown) {
  const raw = markdown.replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\r\n]/g, '')).split(/\r\n?|\n/);
  // 从对话里整段复制的方案常被包在一对代码围栏中。正文里的示例仍跳过。
  const first = raw.findIndex(s => s.trim());
  const last = raw.findLastIndex(s => s.trim());
  const outer = raw[first]?.trim().match(/^(`{3,}|~{3,})\s*(?:md|markdown)?$/i)?.[1];
  if (outer && first < last && raw[last].trim() === outer && !raw.slice(first + 1, last).some(s => s.trim() === outer)) {
    raw[first] = raw[last] = '';
  }
  let fence;
  return raw.map((s, i) => {
    const mark = s.trim().match(/^(`{3,}|~{3,})/);
    if (fence || mark) {
      if (!fence) fence = mark[1];
      else if (mark?.[1].startsWith(fence) && s.trim() === mark[1]) fence = null;
      return { line: i + 1, text: '' };
    }
    return { line: i + 1, text: plain(s) };
  });
}

// 一个英文词约对应两个汉字。表里只数说明文字，不让模型、技能和人名决定提示语言。
function englishBody(lines, tables) {
  const prose = [];
  for (const { text } of lines) {
    if (!text || text.includes('|') || /^#+\s/.test(text)) continue;
    const label = text.match(/^[-+]?\s*([^:;,]{1,32}):/);
    if (label && ['name', 'role', 'model', 'skill', 'reviewer'].includes(column(label[1]))) continue;
    prose.push(text);
  }
  for (const { rows } of tables) {
    for (const row of rows) prose.push(row.duty ?? (row.name && row.role), row.guard, row.routine, row.reason, row.adjust);
  }
  const body = prose.join(' ').trim() || lines.map(l => l.text).join(' ');
  const han = body.match(/\p{Script=Han}/gu)?.length ?? 0;
  const words = body.match(/[a-z]+(?:[-'’][a-z]+)*/gi)?.length ?? 0;
  return words * 2 > han;
}

// 只取同一小句里直接相连的数字和并发说法。总人数、名单和同时做的任务数都不算。
const numberWords = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
function chineseNumber(word) {
  const digit = n => '零一二三四五六七八九'.indexOf(n);
  const [tens, ones] = word.replaceAll('两', '二').split('十');
  if (ones === undefined) return digit(tens);
  return (tens ? digit(tens) : 1) * 10 + (ones ? digit(ones) : 0);
}

function concurrencyFact(clause) {
  const en = clause.toLowerCase().replace(/\s+/g, ' ').trim().replace(/[。!]$/, '')
    .replace(/\b[a-z]+\b/g, w => numberWords.includes(w) ? String(numberWords.indexOf(w)) : w);
  if (/[一二两三四五六七八九]{2}|[\d一二两三四五六七八九十]\s*[-~–—至到或]\s*[\d一二两三四五六七八九十]/.test(en)) return;
  const zh = compact(en).replace(/[一二两三四五六七八九十]{1,3}(?=个|名|位|人|台|bot|$)/g, chineseNumber);
  if (/约|可能|也许|预计|考虑|建议|不许|不能(?!超过)|不要|不会|不得(?!超过)|禁止|无需|并非|原来|曾经|分批|轮流|排队|同时(?:在岗|在线|待命)|左右|至少|以上|[几多]人/.test(zh)
      || /\b(?:about|roughly|around|maybe|might|could|assume|estimate|at least|in batches|take turns|sequentially|instead of|previously|avoid|never|not|won['’]t|don['’]t)\b/.test(en)
      || /\d(?:[-~–—至到或]|to|or)\d|\d[./]\d|\d[+%]/.test(zh)) return;

  const zhCap = /(?:并发|并行|同时运行)(?:人数|数|量|度)?(?:上限|限制|最多|不超过)(?:是|为|在|:|=)*(\d+)(?:个)?(?:人|位|名|台|bots?|机器人|成员|$)/.exec(zh);
  const enCap = /\b(?:(?:concurrency|parallelism|parallel|concurrent)(?: (?:bots?|agents?|workers?|sessions?|helpers?))? (?:limit|cap|max(?:imum)?)|max(?:imum)? (?:concurrency|parallelism|(?:parallel|concurrent) (?:bots?|agents?|workers?|sessions?|helpers?)))(?: (?:is|of))?\s*[:=]?\s*(\d+)(?= (?:bots?|agents?|people|workers?|sessions?|helpers?)\b|$)/.exec(en);
  if (zhCap || enCap) return { cap: true, count: Number((zhCap ?? enCap)[1]) };

  const zhRun = /(?:同时|并行|并发|同一时间)(?:最多|只能|只允许|允许|可|可以|能|安排|计划|运行|开工|开|启动|跑|干活|干|做|上|有|让|:|=){0,5}(\d+)(?:个|位|名|台)?(?:人|成员|机器人|bots?|代理|$)|(?:^|[^\d])(\d+)(?:个|位|名|台)?(?:人|成员|机器人|bots?|代理)(?:会|可以|能|可|将|一起)?(?:同时|并行|并发|同一时间)/.exec(zh);
  const enRun = /\b(\d+) (?:(concurrent|simultaneous|parallel) )?(bots?|agents?|people|workers?|members?|helpers?|assistants?|sessions?|teammates?)\b( (?:(?:will |can |may |are |to )?(?:run|work|start|operate|running|working|active|be active) )?(?:at once|at a time|at the same time|in parallel|concurrently|simultaneously)\b)?/.exec(en);
  if (!zhRun && !enRun?.[2] && !enRun?.[4]) return;
  const match = zhRun ?? enRun;
  if (!match) return;
  const cap = /最多|至多|上限|不超过|不得超过|不能超过|只能|只允许|限同时|限并发|限制|平台(?:允许|支持|能|可)/.test(zh)
    || /\b(?:limit|limited to|cap|capped at|max(?:imum)?|at most|no more than|up to|only|platform (?:allows|can run)|supports)\b/.test(en);
  if (!cap && (/可以|允许|支持|最多|可同时|能同时/.test(zh) || /\b(?:can|may|allows?)\b/.test(en) || /^sessions?$/.test(enRun?.[3]))) return;
  return { cap, count: Number(match[1] ?? match[2]) };
}

function checkConcurrency(lines, warn) {
  const caps = new Set();
  const scheduled = new Map();
  for (const { text, line } of lines) {
    if (!text || text.includes('|')) continue;
    for (const sentence of text.split(/(?<=[。!?])|\.(?!\d)/)) {
      if (/\?|示例|举例|例如|反例|作废|假如|如果|假设|要是|\b(?:if|unless|example|hypothetical)\b/i.test(sentence)) continue;
      for (const part of sentence.split(/[;,]|\s+(?:and|but|while)\s+(?=\d+\s)/i)) {
        if (!/同时|同一时间|并发|并行|concurren|parallel|simultaneous|at (?:once|a time|the same time)/i.test(part)) continue;
        const fact = concurrencyFact(part);
        if (!fact || !Number.isSafeInteger(fact.count)) continue;
        if (fact.cap) caps.add(fact.count);
        else scheduled.set(line, Math.max(scheduled.get(line) ?? 0, fact.count));
      }
    }
  }
  if (caps.size !== 1) return;
  const [limit] = caps;
  for (const [line, count] of scheduled) {
    if (count > limit) warn(line, `安排了 ${count} 人同时干活，超过同时最多 ${limit} 人的上限。请分批安排。`, `You scheduled ${count} people at once. The concurrency limit is ${limit}. Split the work into batches.`);
  }
}

// 空白团队方案只查表头。填了任一答案、正文或表格单元，就按实际方案逐项查。
function blankTeamForm(lines, tables) {
  if (tables.length !== 2 || tables[0].kind !== 'roles' || tables[1].kind !== 'models') return false;
  const [first, ...body] = lines.filter(l => l.text);
  if (!/^主人确认:剩余额度:_+;快、平衡或省:_*;做到什么程度:_*;这次能用多少:_*;用完怎么办:_+。?$/.test(compact(first.text))) return false;
  return body.some(l => l.text === '# 团队方案') && body.every(({ text, line }) =>
    text === '# 团队方案' || /^[^:|]+:$/.test(text) || /^[|:\s-]+$/.test(text) || tables.some(t => t.line === line));
}

function inspect(markdown) {
  const lines = readLines(markdown);
  const skipped = [];
  const tables = tablesIn(lines, (...args) => skipped.push(args));
  const english = englishBody(lines, tables);
  const say = (zh, en) => english ? en : zh;
  const issues = [];
  const report = level => (line, zh, en) => issues.push({ line, level, message: say(zh, en) });
  const error = report(say('错误', 'error'));
  const warn = report(say('提醒', 'warning'));
  const messages = { error, warn, say, english };
  if (!skipped.length && blankTeamForm(lines, tables)) {
    checkRoleHead(tables[0], messages);
    return { english, issues };
  }
  checkDecision(lines, messages);
  if (lines.some(l => l.text)) {
    for (const args of skipped) warn(...args);
    if (!tables.some(t => t.kind === 'roles')) {
      for (const card of cardsIn(lines)) tables.push(card);
    }
    checkTables(lines, tables, messages);
    checkConcurrency(lines, warn);
  }
  // 禁令、反例和问题只管本句。保留分号，仍能看出“小禾写；小禾验”。
  const excluded = /不许|不能|禁止|不得|不要|不准|避免|示例|反例|不允许|不可以|不行|不会|谢绝|拒绝|杜绝|严禁|不接受|作废|\?/;
  for (const { line, text } of lines) {
    if (!text || text.includes('|')) continue;
    const s = compact(text).split(/(?<=[;。!?])/).map(part => excluded.test(part) ? '。' : part).join('');
    const en = text.toLowerCase().split(/(?<=[;.!?])/).filter(part => !/\b(?:never|do not|don['’]t|cannot|must not|avoid|example|not allowed)\b|\?/.test(part)).join(' ');
    if (/(?:不答|不回[复话]?|没回[复话]?|不反对)(?:就|则|视为|当作|默认)(?:直接)?(?:开工|同意|批准)/.test(s)
        || /\b(?:silence|no (?:response|reply|answer)) (?:means|counts as|is) (?:approval|consent)|\bstart (?:work )?if (?:there is no reply|the owner (?:does not|doesn['’]t) (?:reply|respond))/.test(en)) {
      error(line, '主人没回话也要等。请先拿到明确批准再开工。', 'Wait for explicit approval from the owner before starting. Silence is not approval.');
    }
    if (/(?:同时|并行|一起)(?:修改|改写|编辑|改|写)同一(?:份|个)文件/.test(s)
        || /\b(?:edit|change|write) the same file (?:at the same time|together|in parallel|simultaneously)/.test(en)) {
      warn(line, '请核对改文件的时间。同一份文件同一时间只让一个人改。', 'Only one person should edit the same file at a time. Check the schedule.');
    }
    const same = /(?:^|[,:;。])(?:由)?([\p{L}\d_-]{1,16}?)(?:负责)?(?:写|编写|开发|实现)[^,;。]{0,30}[,;](?:再)?(?:由)?\1(?:负责)?(?:验收|复核|检查|验|查)(?:$|[。;,])/u;
    if (same.test(s) || /(?:自己|本人)写[^。;]{0,8}(?:自己|本人)验收|自写自验/.test(s)
        || /\b([a-z][\w-]*) writes?\b[^,;.]{0,40}[,;]\s*(?:then )?\1 (?:reviews?|checks?)\b/.test(en)) {
      error(line, '写的人不能验收自己的活。请另找一个人验收。', 'Writers cannot review their own work. Choose another reviewer.');
    }
  }
  return { english, issues: issues.sort((a, b) => a.line - b.line) };
}

export function checkPlan(markdown) {
  return inspect(markdown).issues;
}

function main(args) {
  if (args.length !== 1 || ['-h', '--help'].includes(args[0])) {
    console.log('用法：botschool-plan 团队/方案.md\n有错误会返回 1，只有提醒时返回 0。\nUsage: botschool-plan team/plan.md\nExit codes: 0 for no errors, 1 for plan errors, 2 for a command or file problem.');
    return args.length === 1 ? 0 : 2;
  }
  let markdown;
  try {
    markdown = readFileSync(args[0], 'utf8');
  } catch (e) {
    console.error(`读不了方案“${args[0]}”（${e.code}）。请检查文件路径和读取权限。\nCannot read the plan. Check the path and read permissions.`);
    return 2;
  }
  try {
    const { english, issues } = inspect(markdown);
    for (const { line, level, message } of issues) console.log(`${english ? `Line ${line}` : `第 ${line} 行`} [${level}] ${message}`);
    const errors = issues.filter(i => i.level === (english ? 'error' : '错误')).length;
    const warnings = issues.length - errors;
    console.log(english ? `Checked: ${errors} error${errors === 1 ? '' : 's'}, ${warnings} warning${warnings === 1 ? '' : 's'}.` : `检查完毕：${errors} 处错误，${warnings} 条提醒。`);
    return errors ? 1 : 0;
  } catch (e) {
    console.error(`检查没能完成，请检查教材和技能清单是否齐全（${e.code ?? e.message}）。\nCould not finish. Check that the guides and skill list are installed.`);
    return 2;
  }
}

// Node 20 没有 import.meta.main。npm 在 Unix 上用符号链接启动命令。
if (import.meta.main ?? (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === script)) {
  process.exitCode = main(process.argv.slice(2));
}
