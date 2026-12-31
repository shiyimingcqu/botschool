// node scripts/check-page.mjs [--jobs 1|2] [--shots <文件夹>]；--key-shots <文件夹> 单独检查三种宽度并截取关键帧。
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { EventEmitter, once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { runInNewContext } from 'node:vm';

function installedPath(file) {
  try { return realpathSync(file); }
  catch { return existsSync(file) ? file : undefined; }
}

export function findBrowsers(platform = process.platform, lookup = installedPath) {
  if (platform === 'linux') {
    // 同一个程序常有两个链接。保留第一个命令名，避免启动失败后又试一遍。
    const browsers = new Map();
    for (const file of [
      '/usr/bin/microsoft-edge', '/usr/bin/microsoft-edge-stable',
      '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium', '/usr/bin/chromium-browser',
    ]) {
      const path = lookup(file);
      if (path && !browsers.has(path)) browsers.set(path, file);
    }
    return [...browsers.values()];
  }
  const dirs = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
  const candidates = platform === 'win32' ? [
    ...dirs.map(dir => join(dir, 'Microsoft/Edge/Application/msedge.exe')),
    ...dirs.map(dir => join(dir, 'Google/Chrome/Application/chrome.exe')),
  ] : [
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  const first = candidates.find(existsSync);
  return first ? [first] : [];
}

// 白名单只包含 docs 顶层的网页资源。
function pageServer() {
  const docs = fileURLToPath(new URL('../docs/', import.meta.url));
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
    '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' };
  const files = new Map();
  for (const entry of readdirSync(docs, { withFileTypes: true })) {
    const type = types[extname(entry.name)];
    if (entry.isFile() && type) files.set('/' + encodeURIComponent(entry.name), { type, data: readFileSync(join(docs, entry.name)) });
  }
  return createServer((req, res) => {
    const path = req.url.split('?')[0];
    const file = files.get(path === '/' ? '/index.html' : path);
    if (!file) return res.writeHead(404).end();
    res.setHeader('Content-Type', file.type);
    res.setHeader('Cache-Control', 'no-store');
    res.end(file.data);
  });
}

// 只连接这次启动的浏览器。用 DevTools 协议驱动一个独立标签页。
async function connect(endpoint, signal) {
  const socket = new WebSocket(endpoint);
  signal.addEventListener('abort', () => socket.close(), { once: true });
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(Error('连不上浏览器的调试地址'));
  });
  const events = new EventEmitter();
  let id = 0, sessionId;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) events.emit(String(message.id), message);
    else if (message.sessionId === sessionId) events.emit(message.method, message.params);
  };
  async function send(method, params = {}) {
    const response = once(events, String(++id), { signal: AbortSignal.timeout(15000) });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
    const [message] = await response;
    if (message.error) throw Error(`${method}: ${message.error.message}`);
    return message.result;
  }
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  ({ sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }));
  async function evaluate(fn, ...args) {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true,
    });
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  }
  return { send, events, evaluate, targetId, close: () => send('Browser.close').finally(() => socket.close()) };
}

async function prepare({ send, events }, origin, errors) {
  events.on('Runtime.exceptionThrown', ({ exceptionDetails: e }) => errors.add(`脚本报错：${e.exception?.description || e.text}`));
  events.on('Runtime.consoleAPICalled', ({ type, args }) => {
    if (type === 'error' || type === 'assert') errors.add(`控制台报错：${args.map(a => a.value ?? a.description).join(' ')}`);
  });
  events.on('Network.responseReceived', ({ response }) => {
    if (response.status >= 400) errors.add(`HTTP ${response.status} ${new URL(response.url).pathname}`);
  });
  // 没有 HTTP 响应的脚本加载失败也要报出文件名。首图用的 win 来自 cast.js。
  const requests = new Map();
  events.on('Network.requestWillBeSent', ({ requestId, request }) => {
    if (request.url.startsWith(origin + '/')) requests.set(requestId, new URL(request.url).pathname);
  });
  events.on('Network.loadingFinished', ({ requestId }) => requests.delete(requestId));
  events.on('Network.loadingFailed', ({ requestId, errorText }) => {
    if (requests.has(requestId)) errors.add(`加载失败：${requests.get(requestId)} ${errorText}`);
    requests.delete(requestId);
  });
  events.on('Fetch.requestPaused', ({ requestId, request }) => {
    const local = request.url.startsWith(origin + '/');
    if (!local) errors.add('页面发起了非本站请求，已拦截');
    const action = local ? send('Fetch.continueRequest', { requestId }) : send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
    action.catch(e => errors.add(e.message));
  });
  for (const domain of ['Page', 'Runtime', 'Network']) await send(`${domain}.enable`);
  await send('Fetch.enable', { patterns: [{ urlPattern: 'http*://*' }] });
  // 记录点击实际传给 writeText 的内容，避免读写用户的系统剪贴板。
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    if (location.origin === ${JSON.stringify(origin)}) {
      window.copyWrites = [];
      navigator.clipboard.writeText = async text => { window.copyWrites.push(text); };
    }
  ` });
}

async function click({ send, evaluate }, selector) {
  const point = await evaluate(selector => {
    const button = document.querySelector(selector);
    if (!button) throw Error(`找不到按钮 ${selector}`);
    button.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = button.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, selector);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
  }
}

async function checkButtons(page, errors, targets = { 'header .copy': '#prompt', '#join .copy': '#prompt' }) {
  let copied = 0;
  for (const [selector, target] of Object.entries(targets)) {
    await page.evaluate(() => { window.copyWrites.length = 0; });
    await click(page, selector);
    const ok = await page.evaluate(async target => {
      const prompt = document.querySelector(target)?.textContent;
      const start = performance.now();
      while (!window.copyWrites.length && performance.now() - start < 1000) await new Promise(requestAnimationFrame);
      return !!prompt && window.copyWrites.length === 1 && window.copyWrites[0] === prompt;
    }, target);
    if (ok) copied++;
    else errors.add(`复制内容与 ${target} 不一致：${selector}`);
  }
  return `复制=${copied}/${Object.keys(targets).length}`;
}

// 每幕和幕内换景各取一个稳定时刻，包含字卡和最后的定格。
const filmShots = [
  [3.25], [5, 8.3], [9.7, 11.6, 16.35], [18.5, 20.4, 22.9, 24.5, 25.5, 27.7],
  [31.2], [32.4], [33.6, 35.4, 38.3, 40.2, 42.4], [44.2, 46.7, 50.6], [52.7, 55.2, 57.32, 58.9, 61.19],
];

async function seek(page, seconds) {
  await page.evaluate(seconds => {
    const range = document.querySelector('#film-progress');
    range.value = seconds;
    range.dispatchEvent(new Event('input', { bubbles: true }));
  }, seconds);
}

// 改前按进度条的最小步长（0.01 秒）记录。用全新的画笔计数器，避免页面上
// 其他角色的裁切编号、浏览器抗锯齿和截图编码影响逐字节对照。
function checkOriginalFilm() {
  const code = ['cast', 'film'].map(name => readFileSync(new URL(`../docs/${name}.js`, import.meta.url), 'utf8')).join('\n');
  const { draw, duration } = runInNewContext(code + '\n;BotSchoolFilm');
  const svg = createHash('sha256'), captions = createHash('sha256');
  for (let i = 0; i <= 6119; i++) {
    const frame = draw(i / 100, false);
    svg.update(frame.svg);
    captions.update(JSON.stringify(frame.cue ?? null));
  }
  if (svg.digest('hex') !== 'e26061311cf17aa07d2b5f9e073809980fa1206a32ee1ba76f55ec17b83fe19f') throw Error('桌面 SVG 与改前不同');
  if (duration !== 61.19 || captions.digest('hex') !== '68841a71ab823752b74beeff0fef65f44c4cd61472af8b12f2c071f8e02abcac') throw Error('字幕或时间与改前不同');
  console.log('通过：桌面 SVG、字幕和时间与改前一致，共 6120 个时刻。');
}

async function checkDesktop(page, errors) {
  const issues = await page.evaluate(times => {
    const svg = document.querySelector('#film svg'), bar = document.querySelector('#film-progress');
    const expected = svg.cloneNode(false), issues = [];
    const rect = svg.getBoundingClientRect();
    if (rect.width !== 1114 || rect.height !== 626.625 || svg.getAttribute('viewBox') !== '0 0 1920 1080' ||
        document.querySelector('.film-notes').getClientRects().length) issues.push('桌面画幅或画面下方的说明位置变了');
    // 页面其他动画共用画笔，实际播放时只忽略每次重画都会变化的裁切编号。
    const markup = el => el.innerHTML.replace(/(id="|url\(#)([esw])\d+/g, '$1$2');
    for (const t of times) {
      bar.value = t;
      bar.dispatchEvent(new Event('input', { bubbles: true }));
      const frame = BotSchoolFilm.draw(t, false);
      expected.innerHTML = frame.svg;
      if (markup(expected) !== markup(svg) || document.querySelector('#film-caption').textContent !== (frame.cue?.text ?? '')) issues.push(`${t}s 桌面没有显示原画面或字幕`);
    }
    return issues;
  }, filmShots.flat());
  for (const issue of issues) errors.add(issue);
  return ` 桌面画面=${filmShots.flat().length}处`;
}

async function captureFilm(page, prefix, keyOnly = false) {
  for (const [scene, times] of filmShots.entries()) {
    for (const [index, seconds] of times.entries()) {
      if (keyOnly && ![3.25, 16.35, 42.4].includes(seconds)) continue;
      await seek(page, seconds);
      const clip = await page.evaluate(() => {
        const r = document.querySelector('#film').getBoundingClientRect();
        const pad = Math.min(10, r.left);
        return { x: r.left + scrollX - pad, y: r.top + scrollY - 10, width: r.width + pad * 2, height: r.height + 20, scale: 1 };
      });
      const { data } = await page.send('Page.captureScreenshot', { format: 'png', clip });
      writeFileSync(`${prefix}-${scene + 1}-${index + 1}-${seconds}s.png`, Buffer.from(data, 'base64'));
    }
  }
}

async function checkKeyShots({ page, errors }, origin, folder) {
  mkdirSync(folder, { recursive: true });
  await page.send('Emulation.setEmulatedMedia', { features: [
    { name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: 'light' },
  ] });
  for (const width of [320, 390, 1440]) {
    await page.send('Emulation.setDeviceMetricsOverride', { width, height: width === 1440 ? 900 : 844, mobile: width < 800, deviceScaleFactor: 1 });
    const loaded = once(page.events, 'Page.loadEventFired', { signal: AbortSignal.timeout(15000) });
    await Promise.all([loaded, page.send('Page.navigate', { url: `${origin}/?key=${width}` })]);
    const fits = await page.evaluate(async w => {
      document.querySelector('#film').scrollIntoView({ block: 'center' });
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const film = document.querySelector('#film');
      return innerWidth === w && film.scrollWidth <= film.clientWidth && document.documentElement.scrollWidth <= w;
    }, width);
    if (!fits) errors.add(`${width}px 横向溢出或视口宽度错误`);
    const result = width === 1440 ? await checkDesktop(page, errors) : await checkMobile(page, errors);
    await captureFilm(page, join(folder, `${width}-film`), true);
    console.log(`${width}px${result} 截图 3 张`);
  }
  if (errors.size) throw Error([...errors].join('；'));
  console.log(`通过：九张关键画面保存在 ${folder}`);
}

async function checkMobile(page, errors) {
  const { issues, minimum } = await page.evaluate(() => {
    const issues = [], svg = document.querySelector('#film svg');
    const notes = document.querySelector('.film-notes'), box = notes.getBoundingClientRect();
    if (!notes.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
        box.top < svg.getBoundingClientRect().bottom || box.right > innerWidth || notes.scrollWidth > notes.clientWidth ||
        parseFloat(getComputedStyle(notes).fontSize) < 14 || !['动画演示，非实际运行画面', 'Dot 需要能用它的 ChatGPT 套餐', '真实项目的派活记录'].every(s => notes.innerText.includes(s))) {
      issues.push('画面下方的说明缺失或显示不完整');
    }
    // 只测文字已定住的时刻。屏幕上的字号必须计入 viewBox 和父级动画的缩放。
    const samples = [
      [3.25, '下一步干啥？ 我卡住了！ 做完了，然后呢 这个谁来定？ 在吗在吗 老板？？ 又报错了！ 要改吗？ 过不去啊 急急急'],
      [5, '怎么 管AI 998 页'], [11.6, '做一套50家门店的管理系统'],
      [16.35, '分工 模型 技能 写代码 做页面 挑毛病 做测试 强模型 快模型 省钱款 接口设计 页面排版 代码审查 自动测试'],
      [20.4, '行，开工！ 已交1件 在写 在画 在测'], [22.9, '已交6件'], [24.5, '试了2次，过不去'], [27.7, '你的手机 0条打扰'],
      [42.4, 'ChatGPTDot 接口 页面 测试 文档 数据 审查 Codex额度 一格没动 Muse 免费版'],
      [50.6, '一天的派活条数'], [52.7, '去BotSchool上学！'], [57.32, 'GitHub'], [61.19, 'github.com/shiyimingcqu/botschool'],
    ];
    let minimum = Infinity;
    const bar = document.querySelector('#film-progress');
    for (const [t, labels] of samples) {
      bar.value = t;
      bar.dispatchEvent(new Event('input', { bubbles: true }));
      const frame = svg.getBoundingClientRect();
      const texts = [...svg.querySelectorAll('text')];
      for (const label of labels.split(' ')) {
        const el = texts.find(e => e.textContent.replace(/\s/g, '') === label);
        if (!el) { issues.push(`${t}s 缺少 ${label}`); continue; }
        const { a, b } = el.getScreenCTM(), r = el.getBoundingClientRect();
        const px = parseFloat(getComputedStyle(el).fontSize) * Math.hypot(a, b);
        minimum = Math.min(minimum, px);
        if (px < 14 || !r.width || r.left < frame.left || r.right > frame.right || r.top < frame.top || r.bottom > frame.bottom) {
          issues.push(`${t}s「${label}」只有 ${px.toFixed(1)}px 或超出画面`);
        }
      }
    }
    return { issues, minimum };
  });
  for (const issue of issues) errors.add(issue);
  return ` 手机重点字最小=${minimum.toFixed(1)}px`;
}

// 电脑繁忙或浏览器限速时，页面可能根本没有足够的绘制机会。此时不能判定动画正常或损坏。
class Busy extends Error {}
function assessFrames(selectors, fps, raf, elapsed) {
  if (fps.every(n => n >= 2)) return;
  const detail = `${selectors.join(' / ')} = ${fps.join('/')} 帧/秒，浏览器每秒给了 ${raf} 次绘制机会，实测 ${elapsed}ms`;
  if (raf < 4) throw new Busy(`绘制机会不足：${detail}`);
  throw Error(`动画更新不足：${detail}`);
}

// 检查真实绘制次数，不能仅靠进度条推断 SVG 在动。
async function measureFrames(page, selectors, ms) {
  const { fps, raf, elapsed } = await page.evaluate(async (selectors, ms) => {
    const counts = selectors.map(() => 0);
    const observers = selectors.map((selector, i) => {
      const el = document.querySelector(selector);
      const r = el.getBoundingClientRect();
      if (document.hidden || r.bottom <= 0 || r.top >= innerHeight) throw Error(`计时时不可见：${selector}`);
      const observer = new MutationObserver(() => counts[i]++);
      observer.observe(el, { childList: true });
      return observer;
    });
    let frames = 0, id;
    const count = () => { frames++; id = requestAnimationFrame(count); };
    id = requestAnimationFrame(count);
    const start = performance.now();
    await new Promise(resolve => setTimeout(resolve, ms));
    const elapsed = performance.now() - start;
    observers.forEach(o => o.disconnect());
    cancelAnimationFrame(id);
    const rate = n => +(1000 * n / elapsed).toFixed(1);
    return { fps: counts.map(rate), raf: rate(frames), elapsed: Math.round(elapsed) };
  }, selectors, ms);
  assessFrames(selectors, fps, raf, elapsed);
  return fps;
}

async function checkFilm(page, width, reduce, errors, prefix) {
  const { evaluate, send, targetId } = page;
  await evaluate(() => {
    window.paintCount = 0;
    new MutationObserver(() => window.paintCount++).observe(document.querySelector('#film svg'), { childList: true });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) window.visibleSince = performance.now();
    });
  });
  // 等到实际切换或绘制发生。超时仍返回现场值，让对应的断言失败。
  const state = (until, from) => evaluate(async (until, from) => {
    const svg = document.querySelector('#film svg');
    const time = () => document.querySelector('#film-progress').valueAsNumber;
    const action = () => document.querySelector('#film-toggle').getAttribute('aria-label');
    const ready = () => {
      if (until === 'playing') return !document.hidden && action().includes('暂停') && time() > from;
      if (until === 'away') return action().includes('播放') && svg.getBoundingClientRect().bottom <= 0;
      if (until === 'hidden') return document.hidden;
      // 滑块按 0.01 秒取整，可能比播放器早一帧显示 61.19。
      if (until === 'ended') return time() === 61.19 && action().includes('播放') && document.querySelector('.film-controls.ended');
      return true;
    };
    const start = performance.now();
    let frames = 0, id;
    const count = () => { frames++; id = requestAnimationFrame(count); };
    if (until === 'playing' || until === 'ended') id = requestAnimationFrame(count);
    while (!ready() && performance.now() - start < 3000) await new Promise(resolve => setTimeout(resolve, 25));
    if (id) cancelAnimationFrame(id);
    const r = svg.getBoundingClientRect();
    return { t: time(), hidden: document.hidden, action: action(), now: performance.now(), visibleSince: window.visibleSince,
      onScreen: r.bottom > 0 && r.top < innerHeight, text: svg.textContent, paints: window.paintCount,
      starved: !!id && !ready() && frames < 12 && !document.hidden && action().includes('暂停') };
  }, until, from);
  async function stationary(reason, until) {
    const before = await state(until);
    if (before.starved) throw new Busy(`${reason}等待 3 秒，浏览器给的绘制机会不足`);
    await delay(300);
    const after = await state();
    if (before.paints !== after.paints || before.t !== after.t) errors.add(`${reason}仍在绘制或计时`);
    return before;
  }
  function checkResume(reason, before, after, since) {
    if (after.starved) throw new Busy(`${reason}等待 3 秒，浏览器给的绘制机会不足`);
    const delta = after.t - before.t, elapsed = (after.now - since) / 1000;
    if (after.hidden || !after.onScreen || !after.action.includes('暂停') || delta <= 0 || !Number.isFinite(elapsed) || delta > elapsed + .1) {
      errors.add(`${reason}未从原处续播：${before.t} → ${after.t} 秒，回来后过了 ${elapsed.toFixed(3)} 秒`);
    }
  }
  await click(page, 'a[href="#film"]');
  if (reduce) {
    const still = await stationary('减少动态时');
    if (still.t !== 0 || !still.text.includes('十个 AI 员工') || !still.action.includes('播放')) errors.add('减少动态未停在首帧');
    if (still.action.includes('播放')) await click(page, '#film-toggle');
  }
  const start = await state('playing', 0);
  if (start.starved) throw new Busy('开始播放时浏览器给的绘制机会不足');
  if (!start.action.includes('暂停')) throw Error(reduce ? '减少动态时无法手动播放' : '进入视区未自动播放');
  const picture = () => evaluate(() => document.querySelector('#film svg').innerHTML.replace(/(id="|url\(#)([esw])\d+/g, '$1$2'));
  const first = await picture();
  const [fps] = await measureFrames(page, ['#film svg'], 1100);
  const playing = await state();
  if (playing.t <= start.t || !playing.action.includes('暂停') || await picture() === first) {
    errors.add(reduce ? '减少动态时无法手动播放' : '进入视区未自动播放');
  }

  await evaluate(() => document.querySelector('#join').scrollIntoView());
  const away = await stationary('离开视区后', 'away');
  if (away.onScreen) errors.add('未滚出动画区域');
  const scrollTime = await evaluate(() => {
    document.querySelector('#film').scrollIntoView({ block: 'center' });
    return performance.now();
  });
  checkResume('滚回时', away, await state('playing', away.t), scrollTime);

  const tab = await send('Target.createTarget', { url: 'about:blank' });
  let hidden;
  try {
    await send('Target.activateTarget', { targetId: tab.targetId });
    hidden = await stationary('切换标签页后', 'hidden');
    if (!hidden.hidden) errors.add('未能切到后台标签页');
  } finally {
    await send('Target.activateTarget', { targetId });
    await send('Target.closeTarget', { targetId: tab.targetId });
  }
  const resumed = await state('playing', hidden.t);
  checkResume('切回标签页', hidden, resumed, resumed.visibleSince);
  await click(page, '#film-toggle');
  const paused = await stationary('手动暂停后');
  if (!paused.action.includes('播放')) errors.add('暂停按钮名称未更新');
  await evaluate(() => document.querySelector('#join').scrollIntoView());
  await delay(100);
  await evaluate(() => document.querySelector('#film').scrollIntoView({ block: 'center' }));
  await delay(200);
  if ((await state()).t !== paused.t) errors.add('滚回后忘记了手动暂停');

  const bar = await evaluate(() => document.querySelector('#film-progress').getBoundingClientRect().toJSON());
  for (const [type, ratio] of [['mousePressed', .2], ['mouseMoved', .82], ['mouseReleased', .82]]) {
    await send('Input.dispatchMouseEvent', { type, x: bar.x + bar.width * ratio, y: bar.y + bar.height / 2,
      button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
  }
  const dragged = await state();
  if (Math.abs(dragged.t - 50) > 1.5 || !dragged.text.includes('真实项目')) errors.add('拖动进度未跳到对应画面');
  for (const type of ['rawKeyDown', 'keyUp']) {
    await send('Input.dispatchKeyEvent', { type, key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
  }
  if (Math.abs((await state()).t - dragged.t + 1) > .02) errors.add('键盘无法后退一秒');

  await seek(page, 50.6);
  const readable = await evaluate(narrow => {
    const caption = document.querySelector('#film-caption'), svg = document.querySelector('#film svg');
    const r = caption.getBoundingClientRect(), picture = svg.getBoundingClientRect();
    return caption.textContent === '大部分交接和返工，都没惊动主人' && !svg.textContent.includes(caption.textContent) &&
      caption.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && getComputedStyle(caption).clipPath === 'none' &&
      parseFloat(getComputedStyle(caption).fontSize) >= 16 &&
      r.height > 0 && r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth &&
      caption.scrollWidth <= caption.clientWidth && (narrow ? r.top >= picture.bottom - 1 : r.bottom <= picture.bottom);
  }, width === 390);
  if (!readable) errors.add('字幕位置、内容、字号或可见性异常');
  let checks = '';
  if (width === 390) {
    await seek(page, 8.3);
    const single = await evaluate(() => {
      const caption = document.querySelector('#film-caption');
      return document.querySelector('#film svg').textContent.includes('教 AI 去带 AI') &&
        (!caption.textContent || getComputedStyle(caption).clipPath !== 'none');
    });
    if (!single) errors.add('窄屏标题和字幕重复或标题缺失');
    checks += await checkMobile(page, errors);
  } else checks += await checkDesktop(page, errors);
  if (prefix && !reduce) await captureFilm(page, prefix);
  await seek(page, 60.95);
  await click(page, '#film-toggle');
  const end = await stationary('片尾', 'ended');
  if (end.t !== 61.19 || !end.action.includes('播放') || !end.text.includes('让你的 bot 学会带团队')) errors.add('没有停在最后一幕');
  const replayTime = await evaluate(() => performance.now());
  await click(page, '#film-replay');
  const again = await state('playing', 0);
  if (again.starved) throw new Busy('重播时浏览器给的绘制机会不足');
  if (again.t <= 0 || again.t > (again.now - replayTime) / 1000 + .1 || !again.text.includes('十个 AI 员工')) errors.add('重播没有从头播放');
  return `介绍=${reduce ? '手动' : '自动'} ${fps}帧/秒${checks}`;
}

async function checkScene({ evaluate, send }, name, reduce, errors, shot) {
  await evaluate(async name => {
    const figure = document.querySelector(`[data-bs-scene="${name}"]`);
    if (!figure) throw Error(`找不到动画 ${name}`);
    figure.scrollIntoView({ block: 'center', behavior: 'instant' });
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  }, name);
  const frames = new Set(), pictures = new Set();
  const start = performance.now();
  for (let i = 1; i <= 30; i++) {
    await delay(Math.max(0, start + i * 200 - performance.now()));
    const { svg, overflow } = await evaluate(name => {
      const svg = document.querySelector(`[data-bs-scene="${name}"] svg`);
      if (!svg?.childElementCount) throw Error(`${name} 缺少 SVG 内容`);
      const r = svg.getBoundingClientRect();
      if (document.hidden || !svg.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
          r.width <= 0 || r.height <= 0 || r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) {
        throw Error(`${name} 未完整显示在视区内`);
      }
      const root = document.documentElement;
      return { svg: svg.outerHTML, overflow: root.scrollWidth - root.clientWidth };
    }, name);
    if (overflow > 0) errors.add(`横向溢出 ${overflow}px`);
    frames.add(svg);
    // cast.js 重绘时为裁切路径分配新编号；即使只换了编号，也不能算画面在动。
    pictures.add(svg.replace(/(id="|url\(#)([es])\d+/g, '$1$2'));
    if (shot && i === 24) {
      const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      writeFileSync(shot, Buffer.from(data, 'base64'));
    }
  }
  if (reduce && frames.size !== 1) errors.add(`${name} 减少动态时仍在动`);
  if (!reduce && pictures.size === 1) {
    // 只在整轮图像不变时复核浏览器能否调度绘制，不把新分配的裁切编号当成正常动画。
    const rate = await evaluate(async () => {
      const start = performance.now();
      let n = 0, id;
      const count = () => { n++; id = requestAnimationFrame(count); };
      id = requestAnimationFrame(count);
      await new Promise(resolve => setTimeout(resolve, 1000));
      cancelAnimationFrame(id);
      return n * 1000 / (performance.now() - start);
    });
    if (rate < 4) throw new Busy(`${name} 画面没变，浏览器每秒只给了 ${rate.toFixed(1)} 次绘制机会`);
    errors.add(`${name} 普通模式动画不动`);
  }
  return `${name}=${frames.size}/30（忽略裁切编号后 ${pictures.size}）`;
}

async function sampleCase({ page, errors }, origin, { width, color, reduce, checkEnglish }, shots) {
  const { events, send, evaluate } = page;
  const label = `${checkEnglish ? 'en-' : ''}${width}-${color}-${reduce ? 'reduce' : 'normal'}`;
  errors.clear();
  const results = [], busy = [];
  const record = e => e instanceof Busy ? busy.push(e.message) : errors.add(e.message);
  try {
    await send('Emulation.setDeviceMetricsOverride', { width, height: width === 390 ? 844 : 900, mobile: width === 390, deviceScaleFactor: 1 });
    await send('Emulation.setEmulatedMedia', { features: [
      { name: 'prefers-color-scheme', value: color },
      { name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' },
    ] });
    const loaded = once(events, 'Page.loadEventFired', { signal: AbortSignal.timeout(15000) });
    await Promise.all([loaded, send('Page.navigate', { url: `${origin}/${checkEnglish ? 'en.html' : ''}?${label}` })]);
    const layout = await evaluate(() => ({
      width: innerWidth, dark: matchMedia('(prefers-color-scheme: dark)').matches,
      reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      scripts: [typeof win, typeof BotSchoolScenes, typeof BotSchoolFilm, document.querySelector('#film-progress')?.max],
    }));
    if (layout.width !== width || layout.dark !== (color === 'dark') || layout.reduce !== reduce) errors.add('视口或媒体偏好未生效');
    if (layout.overflow > 0) errors.add(`横向溢出 ${layout.overflow}px`);
    if (checkEnglish) {
      results.push(await checkEnglish(page, errors, shots && join(shots, `${label}.png`), { click, checkButtons }));
      return finish;
    }
    if (layout.scripts.join() !== 'function,object,object,61.19') throw Error(`页面未就绪（cast/scenes/film/player）：${layout.scripts.join('/')}`);
    if (width === 390 && !await evaluate(() => {
      const nav = document.querySelector('nav');
      return nav.offsetHeight === 62 && [...nav.children].every(el => {
        const rect = el.getBoundingClientRect();
        return rect.top < 31 && rect.bottom > 31;
      });
    })) errors.add('390 像素宽时，中文导航应排成一行，高 62 像素');
    for (const name of ['wall', 'team']) {
      try {
        results.push(await checkScene(page, name, reduce, errors, shots && join(shots, `${label}-${name}.png`)));
      } catch (e) { record(e); }
    }
    results.push(await checkButtons(page, errors));
  } catch (e) { errors.add(e.message); }

  // 每对中只有第一组允许自动播放。第二组等在页面下方，前一组测完后先退出页面。
  return finish;
  async function finish() {
    if (!checkEnglish) await measureFilm();
    const blank = once(events, 'Page.loadEventFired', { signal: AbortSignal.timeout(15000) });
    await Promise.all([blank, send('Page.navigate', { url: 'about:blank' })]);
    console.log(`${errors.size ? '失败' : busy.length ? '待复测' : '通过'} ${label} ${results.join(' ')}`);
    for (const message of errors) console.error(`  ${message}`);
    for (const message of busy) console.error(`  电脑繁忙或浏览器限速，无法判断动画是否正常：${message}`);
    if (errors.size) process.exitCode = 1;
    else if (busy.length && !process.exitCode) process.exitCode = 2;
  }
  async function measureFilm() {
    try {
      results.push(await checkFilm(page, width, reduce, errors, shots && join(shots, `${label}-film`)));
      if (width === 1440 && color === 'light' && !reduce) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 3400, mobile: false, deviceScaleFactor: 1 });
        await evaluate(() => scrollTo(0, 0));
        const rates = await measureFrames(page, ['#film svg', '[data-bs-scene="wall"] .bs-stage', '[data-bs-scene="team"] .bs-stage'], 3000);
        results.push(`同屏3秒（介绍/墙/团队）=${rates.join('/')}帧/秒`);
      }
    } catch (e) { record(e); }
  }
}

function hidePaths(text, temp) {
  // Windows 下临时目录通常在个人目录里，先换掉最长的路径。浏览器可能用两种斜线。
  const paths = [[temp, '<TEMP>'], [tmpdir(), '<TEMP>'], [process.env.RUNNER_TEMP, '<TEMP>'], [homedir(), '<HOME>']];
  for (const [dir, label] of paths.filter(([dir]) => dir).sort(([a], [b]) => b.length - a.length)) {
    const pattern = dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll('\\\\', '[\\\\/]');
    text = text.replace(new RegExp(pattern, process.platform === 'win32' ? 'gi' : 'g'), label);
  }
  return text;
}

async function launch(browser, { spawnBrowser = spawn, connectBrowser = connect, timeout = 15000 }) {
  const controller = new AbortController();
  const group = process.platform === 'linux';
  let temp, child, closed, page, timer, status, spawnError;
  let tail = '';
  function forceStop() {
    // Linux 的启动脚本可能另起进程，仍占着错误输出管道。只结束这次新建的进程组。
    if (group) {
      try { process.kill(-child.pid, 'SIGKILL'); return; }
      catch (error) { if (error.code === 'ESRCH') return; }
    }
    child.kill('SIGKILL');
  }
  async function close() {
    let force;
    if (!page) controller.abort();
    if (child?.pid && !status) {
      if (page) {
        page.close().catch(() => {});
        force = setTimeout(forceStop, 3000);
      } else forceStop();
    }
    await closed;
    clearTimeout(force);
    if (temp) rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  try {
    temp = mkdtempSync(join(tmpdir(), 'botschool-page-'));
    child = spawnBrowser(browser, ['--headless=new', `--user-data-dir=${join(temp, 'profile')}`, '--remote-debugging-port=0',
      '--remote-debugging-address=127.0.0.1',
      '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-sync',
      '--disable-component-update', '--disable-extensions', '--mute-audio', '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', 'about:blank'],
    {
      stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, detached: group,
      // Edge 也会在系统临时目录产生辅助文件，让它们随本次用户目录一起清理。
      env: { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp },
    });
    // close 比 exit 晚，等错误输出全部读完才能报出最后几行。启动命令本身也可能失败。
    child.on('error', error => { spawnError = error; });
    closed = new Promise(resolve => child.once('close', (code, signal) => {
      if (child.pid) status = signal ? `信号 ${signal}` : `退出码 ${code}`;
      resolve();
    }));
    const address = new Promise((resolve, reject) => {
      let found = false;
      child.stderr.on('error', reject);
      child.stderr.setEncoding('utf8').on('data', chunk => {
        const text = tail + chunk;
        // 地址甚至可能在编号中间断开。等到分隔符，找到后仍要读，否则管道写满会卡住浏览器。
        if (!found) {
          const url = text.match(/ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\w-]+(?=\s)/)?.[0];
          if (url) { found = true; resolve(url); }
        }
        tail = text.slice(-8192);
      });
    });
    const stopped = closed.then(() => { throw spawnError || Error('浏览器提前退出'); });
    const expired = new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error('等待浏览器启动超时')), timeout);
    });
    const endpoint = await Promise.race([address, stopped, expired]);
    page = await Promise.race([connectBrowser(endpoint, controller.signal), stopped, expired]);
    return { page, errors: new Set(), close };
  } catch (error) {
    await close();
    const lines = hidePaths(tail, temp).trim().split(/[\r\n]+/).slice(-6).map(line => line.slice(-500));
    const reason = hidePaths(`${browser}：${error.message}`, temp);
    throw Error(`${reason}${status ? `（${status}）` : ''}\n  ${lines.join('\n  ') || '没有错误输出'}`);
  } finally {
    clearTimeout(timer);
  }
}

export async function withBrowsers(browsers, jobs, check, options = {}) {
  const failures = [];
  for (const browser of browsers) {
    const lanes = [];
    try {
      for (let i = 0; i < jobs; i++) lanes.push(await launch(browser, options));
    } catch (error) {
      await Promise.all(lanes.map(lane => lane.close()));
      failures.push(error.message);
      continue;
    }
    // 所有组都启动后才准备页面。此后的错误直接交给调用方，不能换浏览器重试。
    try {
      if (failures.length) (options.warn ?? console.warn)(`${failures.join('\n')}\n已改用 ${hidePaths(browser)}。`);
      return await check(lanes);
    } finally {
      await Promise.all(lanes.map(lane => lane.close()));
    }
  }
  throw Error(`浏览器都没能启动：\n${failures.join('\n')}`);
}

async function run(browsers, jobs, shots, keyShots, checkEnglish, englishOnly) {
  if (!englishOnly) checkOriginalFilm();
  if (shots) mkdirSync(shots, { recursive: true });
  const server = pageServer();
  const start = performance.now();
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    await withBrowsers(browsers, jobs, lanes => check(lanes, origin));
  } finally {
    server.close();
    server.closeAllConnections();
  }
  async function check(lanes, origin) {
    for (const { page, errors } of lanes) await prepare(page, origin, errors);
    if (keyShots) return await checkKeyShots(lanes[0], origin, keyShots);
    const { product } = await lanes[0].page.send('Browser.getVersion');
    console.log(`${product}：${jobs} 组并行检查。`);
    if (!englishOnly) console.log('墙和团队每 200ms 采样，共 30 次，分子为不同 SVG 数。帧率逐组按实际 SVG 更新次数计时。');
    const cases = [];
    const englishCases = [];
    for (const width of [1440, 390]) {
      for (const color of ['light', 'dark']) {
        if (!englishOnly) for (const reduce of [false, true]) cases.push({ width, color, reduce });
        englishCases.push({ width, color, reduce: false, checkEnglish });
      }
    }
    cases.push(...englishCases);
    for (let i = 0; i < cases.length; i += jobs) {
      const finish = await Promise.all(lanes.map((lane, j) => sampleCase(lane, origin, cases[i + j], shots)));
      for (const measure of finish) await measure();
    }
    console.log(`${cases.length} 组共用 ${((performance.now() - start) / 1000).toFixed(1)} 秒。`);
    if (shots) console.log(`截图目录：${shots}`);
  }
}

export async function checkPages(checkEnglish, englishOnly = false) {
  const browsers = findBrowsers();
  if (!browsers.length) {
    const supported = process.platform === 'linux' ? 'Microsoft Edge、Google Chrome 或 Chromium' : 'Microsoft Edge 或 Google Chrome';
    console.error(`找不到本机的 ${supported}，无法实测介绍页。`);
    process.exitCode = 2;
    return;
  }
  try {
    const { values: { jobs, shots, 'key-shots': keyShots } } = parseArgs({ options: {
      jobs: { type: 'string', default: '2' }, shots: { type: 'string' }, 'key-shots': { type: 'string' },
    } });
    if (!['1', '2'].includes(jobs) || shots === '' || keyShots === '' || (keyShots && (shots || englishOnly))) {
      throw Error(englishOnly ? '用法：node scripts/check-page-en.mjs [--jobs 1|2] [--shots <文件夹>]' :
        '用法：node scripts/check-page.mjs [--jobs 1|2] [--shots <文件夹> | --key-shots <文件夹>]');
    }
    await run(browsers, keyShots ? 1 : Number(jobs), shots && resolve(shots), keyShots && resolve(keyShots), checkEnglish, englishOnly);
  }
  catch (error) { console.error(`页面检查失败：${error.message}`); process.exitCode = 1; }
}

if (import.meta.main ?? (process.argv[1] && existsSync(process.argv[1]) && (await import('node:fs')).realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))) {
  const { checkEnglish } = await import('./check-page-en.mjs');
  await checkPages(checkEnglish);
}
