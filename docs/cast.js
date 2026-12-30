"use strict";
const K = '#1d1a39', CREAM = '#fff3dc', RED = '#ff5436', BLUE = '#3d63ff', YEL = '#ffc727', PINK = '#ff86b8', LIL = '#a88bff', SKY = '#53c7ff', W = '#fff';
let UID = 0;
const g = (x, y, s, i, r = 0, o = 1) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${Array.isArray(s) ? s.join(' ') : s})" opacity="${o}">${i}</g>`;
const rr = (x, y, w, h, r, f, sw = 8, e = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}" ${sw ? `stroke="${K}" stroke-width="${sw}"` : ''} ${e}/>`;
const cc = (x, y, r, f, sw = 8, e = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${sw ? `stroke="${K}" stroke-width="${sw}"` : ''} ${e}/>`;
const pp = (d, f = 'none', sw = 8, c = K, e = '') => `<path d="${d}" fill="${f}" ${sw ? `stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"` : ''} ${e}/>`;
const tx = (x, y, s, z, f = K, w = 900, a = 'middle', e = '') => `<text x="${x}" y="${y}" font-size="${z}" font-weight="${w}" fill="${f}" text-anchor="${a}" ${e}>${s}</text>`;
/* 软管手脚：深色描边 + 本色芯 */
const hose = (x1, y1, x2, y2, bend, col, w = 20) => { const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1, d = `M${x1} ${y1}Q${mx - dy / l * bend} ${my + dx / l * bend} ${x2} ${y2}`; return pp(d, 'none', w + 12, K) + pp(d, 'none', w - 2, col); };
const glove = (x, y, r = 0, t = 'open', f = 1) => g(x, y, [f, 1], t === 'fist' ? cc(0, 0, 25, W, 7) + pp('M-10-8q12-6 20 2M-12 4q12-4 22 2', 'none', 5) : t === 'point' ? pp('M-10 14C-26 6-22-18-4-20L12-22 48-26c12-1 14 15 2 17L22-4c8 4 6 24-6 26-10 2-18 0-26-8Z', W, 7) : t === 'thumb' ? pp('M-8-10C-10-30-6-46 6-44c10 2 8 20 6 30 18-2 22 8 18 22-4 14-14 18-28 18-18 0-28-8-26-20 2-10 8-14 16-16Z', W, 7) : pp('M-20 10C-34-4-30-14-20-10l4 3-4-24c-1-11 13-13 15-2l1 8 1-13c1-11 16-10 16 1l-1 14 5-10c5-9 17-3 13 7L22 8C18 24 6 30-4 28-14 26-18 18-20 10Z', W, 7), r);
const shoe = (x, y, c, f = 1) => g(x, y, [f, 1], pp('M-16-22C-20-6-22 6-14 8H40C50 8 48-8 36-12 24-15 18-18 14-24Z', c, 7) + pp('M-15 5H42', 'none', 9, W) + pp('M-18 11H44', 'none', 6));
/* 眼睛：大白眼连在一起，靠眼皮和瞳孔演戏 */
function eyes(o, lid, d = 1, one = false) {
  const m = o.eye || 'ok', [lx, ly] = o.look || [0, 0], rx = one ? 44 : 27 * d, ry = one ? 46 : 36 * d, X = one ? [0] : [-rx + 2, rx - 2], id = 'e' + UID++; let h = '', c = '';
  if (m === 'joy' || m === 'shut') return X.map(x => m === 'joy' ? pp(`M${x - rx * .7} 8Q${x} ${-ry * .9} ${x + rx * .7} 8`, 'none', 11) : pp(`M${x - rx * .7} 2Q${x} ${ry * .45} ${x + rx * .7} 2`, 'none', 10)).join('');
  X.forEach(x => { h += `<ellipse cx="${x}" cy="0" rx="${rx}" ry="${ry}" fill="#fff" stroke="${K}" stroke-width="7"/>`; c += `<ellipse cx="${x}" cy="0" rx="${rx}" ry="${ry}"/>`; });
  const pr = (m === 'shock' ? .26 : .48) * rx + (one ? 4 : 2);
  let p = X.map((x, i) => { const q = x + lx * rx * .42 + (m === 'dizzy' ? (i ? 5 : -5) : 0), y = ly * ry * .4; return `<ellipse cx="${q}" cy="${y}" rx="${pr}" ry="${pr * 1.25}" fill="${K}"/><circle cx="${q - pr * .3}" cy="${y - pr * .5}" r="${pr * .34}" fill="#fff"/>`; }).join('');
  const L = m === 'tired' ? .95 : m === 'cool' ? .72 : m === 'mad' || m === 'worry' ? .62 : 0;
  if (L) X.forEach((x, i) => { const s = one ? 0 : (m === 'mad' ? -1 : m === 'worry' ? 1 : 0) * (i ? -1 : 1), t = -ry + ry * L; p += `<path d="M${x - rx - 6} ${-ry - 12}H${x + rx + 6}V${t + s * -13}L${x - rx - 6} ${t + s * 13}Z" fill="${lid}" stroke="${K}" stroke-width="7"/>`; });
  return `<clipPath id="${id}">${c}</clipPath>` + h + `<g clip-path="url(#${id})">${p}</g>` + X.map(x => `<ellipse cx="${x}" cy="0" rx="${rx}" ry="${ry}" fill="none" stroke="${K}" stroke-width="7"/>`).join('');
}
const mouth = (m, s = 1) => g(0, 0, s, { smile: pp('M-26-4Q0 26 26-4', 'none', 8), smirk: pp('M-20 6Q6 14 24-8', 'none', 8), flat: pp('M-20 4H20', 'none', 8), sad: pp('M-22 12Q0-14 22 12', 'none', 8), wave: pp('M-28 4q9-14 18 0t18 0 18 0', 'none', 7), o: `<ellipse cx="0" cy="6" rx="13" ry="17" fill="${K}"/>`, open: pp('M-34-8Q0 0 34-8Q32 38 0 38T-34-8Z', '#7c1533', 8) + pp('M-18 24Q0 12 18 24Q8 35 0 35T-18 24Z', '#ff7d8c', 0), yell: pp('M-36-6Q0-22 36-6Q42 46 0 48T-36-6Z', '#7c1533', 8) + pp('M-22 32Q0 16 22 32Q12 44 0 44T-22 32Z', '#ff7d8c', 0) + pp('M-28-8Q0-18 28-8L25 2Q0-6-25 2Z', W, 0) }[m || 'smile']);
const shade = (d, id, c = 'rgba(29,26,57,.16)') => `<clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})"><path d="${d}" fill="${c}" transform="translate(0 0)" /><path d="${d}" fill="var(--b)" transform="translate(-16 -14)"/></g>`;
const solid = (d, c, sw = 9) => { const id = 's' + UID++; return `<g style="--b:${c}"><path d="${d}" fill="${c}"/>${shade(d, id)}<path d="${d}" fill="none" stroke="${K}" stroke-width="${sw}" stroke-linejoin="round"/></g>`; };
const RBOX = (w, h, r) => `M${-w / 2 + r} ${-h / 2}H${w / 2 - r}Q${w / 2} ${-h / 2} ${w / 2} ${-h / 2 + r}V${h / 2 - r}Q${w / 2} ${h / 2} ${w / 2 - r} ${h / 2}H${-w / 2 + r}Q${-w / 2} ${h / 2} ${-w / 2} ${h / 2 - r}V${-h / 2 + r}Q${-w / 2} ${-h / 2} ${-w / 2 + r} ${-h / 2}Z`;
const cap = (x, y, s, r = 0) => g(x, y, s, pp('M-46-6V24Q0 46 46 24V-6Z', '#2b2752', 8) + pp('M0-44L98-10 0 24-98-10Z', '#3a3570', 8) + pp('M0-10L66 4V44', 'none', 7, YEL) + pp('M58 42H74L78 70H54Z', YEL, 6), r);
/* 身体，中心在 (0,0)；返回画、肩宽、底边、手脚颜色 */
const BODY = {
  lead: o => ({ c: RED, w: 104, b: 78, h: 88, d: solid('M-78-88H78Q112-88 112-54V44Q112 78 78 78H-22L-92 122-70 78H-78Q-112 78-112 44V-54Q-112-88-78-88Z', RED) + pp('M-90-50Q-88-68-70-68', 'none', 9, '#ffb3a2') + g(0, -18, 1, eyes(o, RED)) + g(0, 42, 1, mouth(o.m)) + cap(4, -94, .92, -7) }),
  dev: o => ({ c: BLUE, w: 92, b: 86, h: 84, d: solid(RBOX(196, 172, 40), '#2746d6') + pp(RBOX(156, 128, 30).replace(/^/, ''), '#6d89ff', 7, K, 'transform="translate(0 -13)"') + pp('M-58-54Q-56-62-46-62', 'none', 8, '#c3cfff') + g(0, -26, .92, eyes(o, '#6d89ff')) + g(0, 28, .85, mouth(o.m)) + tx(0, 78, '&lt;/&gt;', 27, W) }),
  page: o => ({ c: YEL, w: 108, b: 80, h: 84, d: solid(RBOX(222, 164, 26), YEL) + pp('M-107-44H107V-56Q107-78 85-78H-85Q-107-78-107-56Z', W, 8) + [RED, YEL, BLUE].map((q, i) => cc(-80 + i * 25, -61, 8, q, 5)).join('') + rr(6, -69, 84, 16, 8, '#e9e4f5', 0) + g(0, -2, .92, eyes(o, YEL)) + g(0, 50, .8, mouth(o.m)) }),
  rev: o => ({ c: LIL, w: 22, b: 118, h: 130, sy: 92, d: rr(-24, 40, 48, 84, 18, '#6a4be0', 9) + pp('M-10 60V104', 'none', 8, '#b7a2ff') + `<circle cx="0" cy="-34" r="98" fill="${LIL}" stroke="${K}" stroke-width="9"/>` + `<circle cx="0" cy="-34" r="74" fill="#dff3ff" stroke="${K}" stroke-width="7"/>` + g(0, -50, 1, eyes(o, '#c5b3ff', 1, true)) + g(0, 16, .62, mouth(o.m)) + pp('M-56-66Q-46-88-26-94', 'none', 9, W) }),
  test: o => ({ c: PINK, w: 86, b: 100, h: 100, d: solid(RBOX(184, 210, 24), PINK) + rr(-72, -76, 144, 164, 10, W, 7) + rr(-40, -120, 80, 40, 14, YEL, 8) + g(0, -28, .88, eyes(o, '#ffd3e4')) + g(0, 24, .72, mouth(o.m)) + [-34, 14].map((x, i) => pp(`M${x - 6} 64l9 9 17-20`, 'none', 8, i ? '#c9c3de' : RED)).join('') }),
  dot: o => ({ c: K, w: 66, b: 66, h: 70, d: cc(0, 0, 72, '#2a2650', 8) + pp('M-46-26Q-36-48-14-52', 'none', 9, '#7a73b8') + g(0, -10, .86, eyes(o, '#2a2650')) + g(0, 36, .7, (o.m === 'open' || o.m === 'yell') ? mouth(o.m) : mouth(o.m).split(K).join(W)) }),
  muse: o => ({ c: SKY, w: 80, b: 72, h: 100, d: solid('M0-112Q14-112 22-94L42-50 90-44Q118-40 98-18L64 16 74 64Q78 92 52 78L0 52-52 78Q-78 92-74 64L-64 16-98-18Q-118-40-90-44L-42-50-22-94Q-14-112 0-112Z', SKY) + g(0, -20, .84, eyes(o, SKY)) + g(0, 28, .72, mouth(o.m)) })
};
/* 站在 (x,y)；手的位置相对身体中心 */
function ch(k, x, y, s, o = {}) {
  const b = BODY[k](o), leg = o.leg ?? 62, cy = -b.b - leg - 8, sy = b.sy ?? 18, L = o.l || [-b.w - 58, 62], R = o.r || [b.w + 58, 62], c = k === 'dot' ? K : b.c, fl = o.feet || [[-34, 0], [34, 0]], arm = k === 'dot' ? '#4a4482' : b.c;
  const legs = [-30, 30].map((q, i) => hose(k === 'rev' ? q * .4 : q, cy + b.b - 12, fl[i][0], fl[i][1] - 18, (i ? -1 : 1) * (o.kb || 6), arm, 18) + shoe(fl[i][0], fl[i][1] - 8, k === 'lead' ? K : k === 'dot' ? YEL : RED, i ? 1 : -1)).join('');
  const aL = hose(-b.w + 8, sy, L[0], L[1], o.bl ?? 26, arm, 18) + glove(L[0], L[1], L[2] || 0, L[3] || 'open', -1), aR = hose(b.w - 8, sy, R[0], R[1], o.br ?? -26, arm, 18) + glove(R[0], R[1], R[2] || 0, R[3] || 'open', 1);
  const under = (o.back || '').includes('l') ? aL : '', un2 = (o.back || '').includes('r') ? aR : '';
  return (o.air ? '' : `<ellipse cx="${x}" cy="${y + 4}" rx="${(b.w + 40) * s}" ry="${13 * s}" fill="${K}" opacity=".16"/>`) + g(x, y, [(o.flip ? -1 : 1) * s, s], legs + g(0, cy, [1 + (o.sq || 0) * .6, 1 - (o.sq || 0)], under + un2 + b.d + (under ? '' : aL) + (un2 ? '' : aR) + (o.held || ''), o.tilt || 0));
}
/* 主人：同一套描边和眼睛。原点在头中心 */
function boss(x, y, s, o = {}) {
  const sk = '#ffc79a', hr = '#2b2140', hd = o.hood || '#ff9d2e', L = o.l || [-150, 250], R = o.r || [150, 250];
  const aL = hose(-96, 168, L[0], L[1], o.bl ?? 40, hd, 40) + (o.lh === false ? '' : g(L[0], L[1], 1.15, cc(0, 0, 25, sk, 7) + pp('M-8 8q8 6 16 0', 'none', 4), L[2] || 0)), aR = hose(96, 168, R[0], R[1], o.br ?? -40, hd, 40) + g(R[0], R[1], 1.15, cc(0, 0, 25, sk, 7) + pp('M-8 8q8 6 16 0', 'none', 4), R[2] || 0);
  const hair = o.messy ? 'M-92-6C-124-22-118-52-98-54-126-84-92-112-70-98-76-140-32-146-20-120-8-160 40-156 34-120 66-150 104-122 84-94 122-92 122-54 100-48 122-28 112-2 92-2 88-30 76-46 62-54 40-34 14-46 2-56-18-34-50-36-62-50-80-40-88-24-92-6Z' : 'M-92 0C-108-70-72-122 0-120 72-122 108-70 92 0 86-28 78-42 66-52 20-32-26-44-44-68-54-48-82-34-92 0Z';
  const torso = `M-70 112Q-126 126-128 190L-134 330H134L128 190Q126 126 70 112Q0 156-70 112Z`;
  const bags = o.eye === 'tired' ? pp('M-52 40q20 12 40 2M12 42q20 10 40-2', 'none', 5, '#c98660') : '';
  return g(x, y, s, (o.behind ? aL + aR : '') + (o.legs || '') + solid(torso, hd) + pp('M-34 142V196M34 142V190', 'none', 7, W) + cc(-34, 200, 7, W, 0) + cc(34, 194, 7, W, 0) + rr(-28, 74, 56, 60, 20, '#eda676', 8)
    + g(0, 0, 1, cc(-92, 12, 19, sk, 8) + cc(92, 12, 19, sk, 8) + `<ellipse cx="0" cy="0" rx="92" ry="96" fill="${sk}" stroke="${K}" stroke-width="9"/>` + bags + g(0, 6, .92, eyes(o, sk)) + pp('M-6 48q8 8 16 0', 'none', 6, '#c98660') + g(0, 68, .72, mouth(o.m)) + `<ellipse cx="-62" cy="52" rx="13" ry="8" fill="#ff7d6b" opacity=".5"/><ellipse cx="62" cy="52" rx="13" ry="8" fill="#ff7d6b" opacity=".5"/>` + pp(hair, hr, 8), o.head || 0) + (o.front || '') + (o.behind ? '' : aL + aR), o.tilt || 0);
}
/* 消息窗：小人探头喊话 */
function win(x, y, s, r, k, msg, col, o = {}) { const id = 'w' + UID++; return g(x, y, s, rr(-196, -112, 412, 250, 24, K, 0) + rr(-206, -124, 412, 250, 24, W, 8) + pp('M-202-80H202V-100Q202-120 182-120H-182Q-202-120-202-100Z', col, 8) + cc(-176, -101, 8, W, 5) + cc(-150, -101, 8, W, 5) + cc(-124, -101, 8, W, 5) + `<clipPath id="${id}"><rect x="-200" y="-76" width="150" height="196" rx="16"/></clipPath><g clip-path="url(#${id})">` + ch(k, -122, k === 'dot' ? 190 : k === 'rev' ? 262 : 216, k === 'rev' ? .92 : .94, { eye: 'worry', m: 'yell', air: 1, look: [.5, .2], ...o }) + `</g>` + rr(-34, -44, 222, 96, 26, '#eeeaf8', 0) + pp('M-28 10L-52 30-20 34Z', '#eeeaf8', 0) + tx(77, 18, msg, Math.min(46, 196 / msg.length), K) + g(196, -118, 1, cc(0, 0, 32, RED, 7) + tx(0, 13, o.n || '9', 36, W)), r); }
