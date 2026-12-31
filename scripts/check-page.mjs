// node scripts/check-page.mjs [--shots <文件夹>]，仅使用 Node 内置模块和本机浏览器。
import { spawn } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

function findBrowser() {
  const dirs = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
  const candidates = process.platform === 'win32' ? [
    ...dirs.map(dir => join(dir, 'Microsoft/Edge/Application/msedge.exe')),
    ...dirs.map(dir => join(dir, 'Google/Chrome/Application/chrome.exe')),
  ] : [
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
  ];
  return candidates.find(existsSync);
}

// 白名单只包含 docs 顶层的网页资源。支持视频播放器发出的字节范围请求。
function pageServer() {
  const docs = fileURLToPath(new URL('../docs/', import.meta.url));
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
    '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp4': 'video/mp4' };
  const files = new Map();
  for (const entry of readdirSync(docs, { withFileTypes: true })) {
    const type = types[extname(entry.name)];
    if (entry.isFile() && type) files.set('/' + encodeURIComponent(entry.name), { type, data: readFileSync(join(docs, entry.name)) });
  }
  return createServer((req, res) => {
    const path = req.url.split('?')[0];
    const file = files.get(path === '/' ? '/index.html' : path);
    if (!file) return res.writeHead(404).end();
    const size = file.data.length;
    res.setHeader('Content-Type', file.type);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Accept-Ranges', 'bytes');
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    if (!range) return res.end(file.data);
    const start = Number(range[1]), end = Math.min(Number(range[2] || size - 1), size - 1);
    if (start > end) return res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
    res.writeHead(206, { 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
    res.end(file.data.subarray(start, end + 1));
  });
}

// 只连接这次启动的浏览器。用 DevTools 协议驱动一个独立标签页。
async function connect(child, closed) {
  const endpoint = await Promise.race([
    new Promise(resolve => child.stderr.on('data', chunk => {
      const url = chunk.toString().match(/ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\w-]+/)?.[0];
      if (url) resolve(url);
    })),
    closed.then(() => { throw Error('浏览器提前退出'); }),
    delay(15000, null, { ref: false }).then(() => { throw Error('等待浏览器启动超时'); }),
  ]);
  const socket = new WebSocket(endpoint);
  await once(socket, 'open', { signal: AbortSignal.timeout(10000) });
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
  return { send, events, evaluate, close: () => send('Browser.close').finally(() => socket.close()) };
}

async function prepare({ send, events }, origin, errors) {
  events.on('Runtime.exceptionThrown', ({ exceptionDetails: e }) => errors.add(`脚本报错：${e.exception?.description || e.text}`));
  events.on('Runtime.consoleAPICalled', ({ type, args }) => {
    if (type === 'error' || type === 'assert') errors.add(`控制台报错：${args.map(a => a.value ?? a.description).join(' ')}`);
  });
  events.on('Network.responseReceived', ({ response }) => {
    if (response.status >= 400) errors.add(`HTTP ${response.status} ${new URL(response.url).pathname}`);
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
    window.copyWrites = [];
    navigator.clipboard.writeText = async text => { window.copyWrites.push(text); };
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

async function checkButtons(page, errors) {
  let copied = 0;
  for (const selector of ['header .copy', '#join .copy']) {
    await page.evaluate(() => { window.copyWrites.length = 0; });
    await click(page, selector);
    const ok = await page.evaluate(async () => {
      const prompt = document.querySelector('#prompt')?.textContent;
      const start = performance.now();
      while (!window.copyWrites.length && performance.now() - start < 1000) await new Promise(requestAnimationFrame);
      return !!prompt && window.copyWrites.length === 1 && window.copyWrites[0] === prompt;
    });
    if (ok) copied++;
    else errors.add(`复制内容与 #prompt 不一致：${selector}`);
  }
  await click(page, '#show');
  const result = await page.evaluate(async () => {
    const video = document.querySelector('video');
    const start = performance.now();
    while (performance.now() - start < 8000) {
      if (video.error) return `视频加载失败：${video.error.message}`;
      if (video.readyState >= 2 && video.videoWidth > 0 && video.currentTime > 0 && !video.paused) {
        return `${video.videoWidth}×${video.videoHeight}`;
      }
      await new Promise(requestAnimationFrame);
    }
    return `视频未开始播放：readyState=${video.readyState}`;
  });
  if (result.startsWith('视频')) errors.add(result);
  return `复制=${copied}/2 视频=${result}`;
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
  if (!reduce && pictures.size === 1) errors.add(`${name} 普通模式动画不动`);
  return `${name}=${frames.size}/30（忽略裁切编号后 ${pictures.size}）`;
}

async function checkCase(page, origin, errors, width, color, reduce, shots) {
  const { events, send, evaluate } = page;
  const label = `${width}-${color}-${reduce ? 'reduce' : 'normal'}`;
  errors.clear();
  const results = [];
  try {
    await send('Emulation.setDeviceMetricsOverride', { width, height: width === 390 ? 844 : 900, mobile: width === 390, deviceScaleFactor: 1 });
    await send('Emulation.setEmulatedMedia', { features: [
      { name: 'prefers-color-scheme', value: color },
      { name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' },
    ] });
    const loaded = once(events, 'Page.loadEventFired', { signal: AbortSignal.timeout(15000) });
    await Promise.all([loaded, send('Page.navigate', { url: `${origin}/?${label}` })]);
    const layout = await evaluate(() => ({
      width: innerWidth, dark: matchMedia('(prefers-color-scheme: dark)').matches,
      reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    if (layout.width !== width || layout.dark !== (color === 'dark') || layout.reduce !== reduce) errors.add('视口或媒体偏好未生效');
    if (layout.overflow > 0) errors.add(`横向溢出 ${layout.overflow}px`);
    for (const name of ['wall', 'team']) {
      try {
        results.push(await checkScene(page, name, reduce, errors, shots && join(shots, `${label}-${name}.png`)));
      } catch (e) { errors.add(e.message); }
    }
    results.push(await checkButtons(page, errors));
  } catch (e) { errors.add(e.message); }
  console.log(`${errors.size ? '失败' : '通过'} ${label} ${results.join(' ')}`);
  for (const message of errors) console.error(`  ${message}`);
  if (errors.size) process.exitCode = 1;
}

async function run(browser, shots) {
  if (shots) mkdirSync(shots, { recursive: true });
  const server = pageServer();
  const temp = mkdtempSync(join(tmpdir(), 'botschool-page-'));
  let child, closed, page;
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = `http://127.0.0.1:${server.address().port}`;
    child = spawn(browser, ['--headless=new', `--user-data-dir=${join(temp, 'profile')}`, '--remote-debugging-port=0',
      '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-sync',
      '--disable-component-update', '--disable-extensions', '--mute-audio', '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', 'about:blank'],
    {
      stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true,
      // Edge 也会在系统临时目录产生辅助文件，让它们随本次用户目录一起清理。
      env: { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp },
    });
    closed = once(child, 'close');
    page = await connect(child, closed);
    const errors = new Set();
    await prepare(page, origin, errors);
    console.log(`${(await page.send('Browser.getVersion')).product}：每幅图每 200ms 采样，共 30 次，分子为不同 SVG 数。`);
    for (const width of [1440, 390]) {
      for (const color of ['light', 'dark']) {
        for (const reduce of [false, true]) await checkCase(page, origin, errors, width, color, reduce, shots);
      }
    }
    if (shots) console.log(`截图目录：${shots}`);
  } finally {
    server.close();
    server.closeAllConnections();
    await page?.close().catch(() => {});
    if (child?.pid) {
      const timer = setTimeout(() => child.kill(), 3000);
      await closed;
      clearTimeout(timer);
    }
    rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

const args = process.argv.slice(2);
const browser = findBrowser();
if (!browser) {
  console.error('找不到本机的 Microsoft Edge 或 Google Chrome，无法实测介绍页。');
  process.exitCode = 2;
} else if (args.length && (args.length !== 2 || args[0] !== '--shots' || !args[1])) {
  console.error('用法：node scripts/check-page.mjs [--shots <文件夹>]');
  process.exitCode = 1;
} else {
  try { await run(browser, args[1] && resolve(args[1])); }
  catch (error) { console.error(`页面检查失败：${error.message}`); process.exitCode = 1; }
}
