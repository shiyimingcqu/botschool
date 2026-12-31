// 单查英文页：node scripts/check-page-en.mjs [--shots <文件夹>]
import { once } from 'node:events';
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// 取指定小节的整个代码块，保留空格和换行，避免只匹配到多行命令里的第一行。
const readme = readFileSync(new URL('../README.en.md', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
function example(heading) {
  const section = readme.split(/(?=^#{2,3} )/m).find(part => part.startsWith(heading + '\n'));
  return section?.match(/^```[^\n]*\n([\s\S]*?)\n```$/m)?.[1];
}
const prompt = example('## Enroll with one prompt');
const install = example('### Optional: install the team-building skill yourself first');

// 按每个单词的实际位置数行，不能只数 HTML 里的 <br>。
function titleLayout() {
  const title = document.querySelector('h1');
  const nodes = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const lines = new Map();
  while (nodes.nextNode()) {
    const node = nodes.currentNode;
    for (const { 0: word, index } of node.data.matchAll(/\S+/g)) {
      range.setStart(node, index);
      range.setEnd(node, index + word.length);
      const y = Math.round(range.getBoundingClientRect().top);
      if (!lines.has(y)) lines.set(y, []);
      lines.get(y).push(word);
    }
  }
  const box = title.getBoundingClientRect();
  return { width: innerWidth, size: parseFloat(getComputedStyle(title).fontSize),
    lines: [...lines.values()].map(words => words.join(' ')),
    overflow: title.scrollWidth > title.clientWidth + 1 || box.left < 0 || box.right > innerWidth };
}

async function checkTitles({ send, evaluate }, errors) {
  const initial = await evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const sizes = [];
  // 桌面用例顺带测三个中间尺寸，最后恢复桌面。390 用原来的手机用例。
  const widths = initial.width === 1440 ? [320, 768, 1024, 1440] : [initial.width];
  for (const width of widths) {
    if (widths.length > 1) await send('Emulation.setDeviceMetricsOverride', {
      width, height: initial.height, mobile: width <= 768, deviceScaleFactor: 1,
    });
    const result = await evaluate(titleLayout);
    if (result.width !== width || result.overflow || result.lines.length !== 2 ||
        result.lines[0] !== 'Teach your bot' || result.lines[1] !== 'to lead a team') {
      errors.add(`标题断行或溢出：${width}px ${JSON.stringify(result)}`);
    }
    sizes.push(`${width}:${result.lines.length}行/${result.size}px`);
  }
  return `标题=${sizes.join(' ')}`;
}

// 在浏览器里检查正文、辅助文字和 SVG 字牌；只豁免导航中的语言链接。
function inspect(scope = 'body') {
  const issues = [];
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth) issues.push(`页面横向溢出 ${root.scrollWidth - root.clientWidth}px`);
  const checkText = text => {
    const match = text.match(/\p{Script=Han}+|\b(?:undefined|unlimited|company)\b/iu);
    if (match) issues.push(`英文页有意外文字：${match[0]}`);
  };
  checkText(document.title);
  checkText(document.querySelector('meta[name="description"]').content);
  for (const el of document.querySelectorAll(`${scope} *:not(script,style)`)) {
    for (const attr of ['aria-label', 'alt', 'title', 'placeholder']) checkText(el.getAttribute(attr) || '');
    if (el.matches('nav a[hreflang="zh-CN"]') && el.textContent === '中文') continue;
    for (const node of el.childNodes) if (node.nodeType === Node.TEXT_NODE) checkText(node.data);
    if (!el.matches('nav, button, .btn, .tag, h1, h2, h3, p, li, small, strong, .person, .person b, th, td, code, summary')) continue;
    if (el.clientWidth && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) {
      issues.push(`文字溢出：${el.innerText.slice(0, 42)} (${el.scrollWidth}×${el.scrollHeight} / ${el.clientWidth}×${el.clientHeight})`);
    }
  }
  return issues;
}

async function capture({ evaluate, send }, shot) {
  const clip = await evaluate(async () => {
    scrollTo(0, 0);
    const cards = document.querySelector('#team');
    await Promise.all(cards.getAnimations({ subtree: true }).map(a => a.finished));
    return { x: 0, y: 0, width: innerWidth, height: document.documentElement.scrollHeight, scale: 1 };
  });
  const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip });
  writeFileSync(shot, Buffer.from(data, 'base64'));
}

export async function checkEnglish(page, errors, shot, { click, checkButtons }) {
  const { evaluate, events } = page;
  const titles = await checkTitles(page, errors);
  const initial = await evaluate(() => {
    // 两幅小动画的文字都在这一帧出现，包括最后进场的 Muse。
    for (const figure of document.querySelectorAll('[data-bs-scene]')) {
      figure.bsScene.pause();
      figure.bsScene.setTime(4.95);
    }
    const get = s => document.querySelector(s)?.textContent;
    return {
      lang: document.documentElement.lang, prompt: get('#prompt'), install: get('#install'),
      intro: document.querySelectorAll('#intro svg').length, film: !!document.querySelector('#film, script[src="film.js"], script[src="player.js"]'),
      wall: get('[data-bs-scene="wall"] svg'), team: get('[data-bs-scene="team"] svg'),
      mode: get('#modes [aria-pressed="true"]'), jobs: document.querySelectorAll('#jobs button').length,
      modes: [...document.querySelectorAll('#modes button')].map(button => button.textContent),
      zh: get('nav a[href="index.html"][hreflang="zh-CN"]'),
    };
  });
  if (initial.lang !== 'en' || initial.zh !== '中文') errors.add('页面语言或中文链接不正确');
  if (!prompt || initial.prompt !== prompt) errors.add('入学提示词与 README.en.md 不一致');
  if (!install || initial.install !== install) errors.add('安装命令与 README.en.md 不一致');
  if (initial.film || !initial.intro || !initial.wall?.includes('Error') || !initial.team?.includes('Free')) errors.add('英文插图缺失或加载了中文短片');
  if (initial.jobs !== 4 || initial.modes.join('/') !== 'Fast/Balanced/Budget' || initial.mode !== 'Balanced') errors.add('项目、模式或默认选项不正确');

  for (const selector of ['nav a[href="#join"]', 'header a[href="#demo"]', 'nav a[href="#demo"]']) {
    await click(page, selector);
    if (!await evaluate(s => location.hash === document.querySelector(s).hash, selector)) errors.add(`跳转失败：${selector}`);
  }
  await click(page, '#join summary');
  if (!await evaluate(() => document.querySelector('#join details').open)) errors.add('安装步骤没有展开');
  for (const issue of await evaluate(inspect)) errors.add(issue);
  if (shot) await capture(page, shot);

  const sizes = { chain: [9, 5, 3], shop: [8, 5, 3], launch: [5, 3, 2], refund: [2, 2, 2] };
  const modes = ['fast', 'balance', 'save'];
  const requests = new Set();
  let checked = 0;
  for (const [job, counts] of Object.entries(sizes)) {
    await click(page, `#jobs [data-choice="${job}"]`);
    const plans = new Set();
    for (const [i, mode] of modes.entries()) {
      await click(page, `#modes [data-choice="${mode}"]`);
      const state = await evaluate(() => ({
        active: [...document.querySelectorAll('[aria-pressed="true"]')].map(el => el.dataset.choice),
        request: document.querySelector('#say').innerText,
        plan: document.querySelector('#result').innerText,
        roles: [...document.querySelectorAll('#team .person')].map(el => el.innerText),
      }));
      requests.add(state.request);
      plans.add(state.plan);
      if (state.active.join() !== [job, mode].join() || !state.request || !state.plan.includes(`${counts[i]} helpers`) ||
          state.roles.length !== counts[i] || state.roles.some(role => !role.includes('Skill: ') || !/Model cost: |Outside help/.test(role))) {
        errors.add(`组队结果不正确：${job}/${mode}`);
      } else checked++;
      for (const issue of await evaluate(inspect, '#demo')) errors.add(`${job}/${mode} ${issue}`);
    }
    if (plans.size !== (job === 'refund' ? 1 : 3)) errors.add(`${job} 的方案没有按预期变化`);
  }
  if (requests.size !== 4) errors.add('四个示例没有显示各自的任务');

  const copies = await checkButtons(page, errors, {
    'header .copy': '#prompt', '#join > .copy': '#prompt', '#join details .copy': '#install',
  });
  for (const issue of await evaluate(inspect)) errors.add(issue);
  await evaluate(() => { navigator.clipboard.writeText = async () => { throw Error('Clipboard unavailable'); }; });
  await click(page, 'header .copy');
  if (!await evaluate(() => location.hash === '#join' && getSelection().toString() === document.querySelector('#prompt').textContent)) {
    errors.add('复制失败时没有选中提示词');
  }
  for (const issue of await evaluate(inspect)) errors.add(issue);

  for (const lang of ['zh-CN', 'en']) {
    const loaded = once(events, 'Page.loadEventFired', { signal: AbortSignal.timeout(5000) });
    await Promise.all([loaded, click(page, `nav a[hreflang="${lang}"]`)]);
    if (!await evaluate(lang => document.documentElement.lang === lang && document.documentElement.scrollWidth <= innerWidth, lang)) {
      errors.add(`语言切换错误或页面溢出：${lang}`);
    }
  }
  return `${titles} 组队=${checked}/12 ${copies} README.en.md 逐字核对、英文文案、插图、布局、手动复制、语言切换`;
}

if (import.meta.main ?? (process.argv[1] && existsSync(process.argv[1]) &&
    realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))) {
  const { checkPages } = await import('./check-page.mjs');
  await checkPages(checkEnglish, true);
}
