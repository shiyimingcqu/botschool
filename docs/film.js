"use strict";
// 定稿的九幕画面与字幕时间（秒）。小人和裁切路径编号与页面共用 cast.js。
const BotSchoolFilm = (() => {
const END = 61.19;
const CUES = [
  [[0.244, 1.582, "请了十个 AI 员工"], [1.746, 2.568, "结果最忙的"], [2.722, 3.413, "是你自己？"]],
  [[3.858, 5.563, "别人都在教你管 AI"], [6.07, 6.74, "这个项目"], [6.933, 8.695, "教 AI 去带 AI"]],
  [[9.339, 9.92, "第一招！"], [10.416, 12.448, "一句话，拉起一支团队"], [12.961, 13.519, "几个人"], [13.698, 14.412, "谁干啥"], [14.657, 15.439, "用哪个模型"], [15.751, 16.41, "配什么技能"], [16.7, 17.503, "全给你配齐"]],
  [[18.148, 18.684, "第二招！"], [19.181, 21.145, "你点个头，它带队一直干"], [21.647, 22.261, "交一件"], [22.585, 23.132, "接一件"], [23.634, 24.46, "谁卡住了"], [24.672, 25.632, "领导自己解决"], [26.145, 28.321, "你从头到尾，只跟它一个说话"]],
  [[28.868, 30.442, "老板，人手不够"], [30.615, 31.773, "要花钱加人吗？"]],
  [[31.993, 32.58, "不要！"]],
  [[33.225, 33.894, "第三招！"], [34.391, 35.842, "不加钱，叫外援"], [36.356, 38.956, "六个 GPT-6.2 Astra 一起上"], [39.135, 40.641, "还不占你的 Codex 额度"], [41.155, 43.03, "Muse 免费版，也能进队"]],
  [[43.676, 44.475, "不是吹的"], [44.992, 47.179, "这套本事，来自一个真实项目"], [47.712, 49.077, "一天一百多条派活"], [49.344, 51.82, "大部分交接和返工，都没惊动主人"]],
  [[52.416, 53.677, "入学只要一句话"], [53.95, 55.37, "免费，开源"], [55.866, 57.286, "GitHub 搜 BotSchool"], [57.548, 59.286, "让你的 AI，学会带团队！"]]
];
const rays = (cx, cy, a, b, n = 22, rot = 0) => rr(-90, -90, 2100, 1260, 0, a, 0) + `<g transform="translate(${cx} ${cy}) rotate(${rot})">` + [...Array(n)].map((_, i) => { const q = i * 2 * Math.PI / n, w = Math.PI / n / 2; return `<path d="M0 0L${Math.cos(q - w) * 1700} ${Math.sin(q - w) * 1700}L${Math.cos(q + w) * 1700} ${Math.sin(q + w) * 1700}Z" fill="${b}"/>`; }).join('') + '</g>';
const big = (x, y, s, z, f = W, a = 'middle', st = K, sw = 26) => `<text x="${x + 7}" y="${y + 9}" font-size="${z}" font-weight="900" text-anchor="${a}" fill="${st}" stroke="${st}" stroke-width="${sw}" stroke-linejoin="round">${s}</text><text x="${x}" y="${y}" font-size="${z}" font-weight="900" text-anchor="${a}" fill="${f}" stroke="${st}" stroke-width="${sw}" stroke-linejoin="round" paint-order="stroke">${s}</text>`;

const c = (i, j = 0) => CUES[i][j][0], ce = (i, j = 0) => CUES[i][j][1];
const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), P = (t, a, b) => cl((t - a) / (b - a)), mix = (a, b, k) => a + (b - a) * k;
const io = k => k * k * (3 - 2 * k), E = (t, a, b) => io(P(t, a, b)), out = k => 1 - (1 - k) ** 3;
const bk = k => k <= 0 ? 0 : k >= 1 ? 1 : 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
const pop = (t, a, d = .32) => Math.max(0, bk(P(t, a, a + d)));                 // 0 到 1，带一点过冲
const slam = (t, a, d = .16) => t < a ? 0 : mix(2.6, 1, out(P(t, a, a + d)));    // 从大砸下来
const drop = (t, a, h = 900, d = .24) => t < a ? -h - 400 : -h * (1 - P(t, a, a + d) ** 2);
const squash = (t, a) => t < a ? 0 : .32 * Math.exp(-(t - a) * 9) * Math.cos((t - a) * 26);
const hop = (t, a, h = 70, d = .4) => { const k = P(t, a, a + d); return -h * 4 * k * (1 - k); };
const shake = (t, a, m = 18) => t < a || t > a + .5 ? [0, 0] : [Math.sin((t - a) * 90) * m * Math.exp(-(t - a) * 8), Math.cos((t - a) * 73) * m * Math.exp(-(t - a) * 8)];
const cam = (s, i) => `<g transform="translate(${s[0]} ${s[1]})">${i}</g>`, zoom = (x, y, z, i) => `<g transform="translate(${x} ${y}) scale(${z}) translate(${-x} ${-y})">${i}</g>`;
const wd = (s, z) => [...s].reduce((a, q) => a + (q.charCodeAt(0) < 256 ? .6 : 1), 0) * z;
const talk = (t, a, b) => t > a && t < b ? ['open', 'o', 'open', 'smile'][Math.floor(t * 9) % 4] : null;
const chip = (x, y, s, z, col, k = 1, f = K, r = 0) => k <= 0 ? '' : g(x, y, k, rr(-wd(s, z) / 2 - 22, -z * .75, wd(s, z) + 44, z * 1.5, 16, col, 7) + tx(0, z * .36, s, z, f), r);
const bub = (x, y, s, z, k = 1, dir = -1, col = W) => { if (k <= 0) return ''; const w = wd(s, z) + 70, h = z * 2; return g(x, y, k, pp(`M${dir * w * .22 - 24} ${h / 2 - 6}L${dir * w * .34} ${h / 2 + 46} ${dir * w * .22 + 30} ${h / 2 - 6}`, col, 9) + rr(-w / 2, -h / 2, w, h, 34, col, 9) + pp(`M${dir * w * .22 - 16} ${h / 2 - 6}H${dir * w * .22 + 22}`, 'none', 10, col) + tx(0, z * .36, s, z)); };
const title = (s, z, t, a, y = 180, f = W, x = 960) => t < a ? '' : g(x, y, slam(t, a), big(0, 0, s, z, f));
const dust = (x, y, t, a, s = 1) => { const k = P(t, a, a + .45); return k <= 0 || k >= 1 ? '' : [-1, 1].map(d => [0, 1, 2].map(i => cc(x + d * (60 + i * 42 + k * 150) * s, y - i * 13 * s - k * 34, (30 - i * 5) * s * (1 - k), W, 6)).join('')).join(''); };
const burst = (x, y, t, a, r = 200, n = 10, col = W) => { const k = P(t, a, a + .4); return k <= 0 || k >= 1 ? '' : [...Array(n)].map((_, i) => g(x, y, 1, pp(`M0 ${-r * (.5 + k * .6)}V${-r * (.7 + k * .75)}`, 'none', 14 * (1 - k) + 3, col), i * 360 / n)).join(''); };
const stamp = (t, a, s, bg, bg2, sub) => cam(shake(t, a + .14, 30), rays(960, 540, bg, bg2, 26, t * 22) + burst(960, 520, t, a + .12, 480, 18) + g(960, 620, slam(t, a, .15), big(0, 0, s, 400, YEL, 'middle', K, 46), -5) + (sub ? '' : ''));
const floor = (col, y = 900) => pp(`M-100 ${y}H2020V1180H-100Z`, col, 9);
const CREW = ['dev', 'page', 'rev', 'test'];

/* 0 开头：十个员工把主人淹了 */
function s0(t, narrow) {
  const m = [['dev', '下一步干啥？', BLUE, 300, 250, -9, .92, -.4], ['test', '我卡住了！', PINK, 1610, 250, 8, .95, -.3], ['page', '做完了，然后呢', YEL, 215, 590, 7, .95, -.2], ['rev', '这个谁来定？', LIL, 1700, 610, -7, 1, .18], ['muse', '在吗在吗', SKY, 560, 470, 5, .72, .42], ['dot', '老板？？', '#4a4482', 1360, 470, -8, .74, .64],
    ['dev', '又报错了！', BLUE, 340, 880, -5, .88, .95], ['page', '要改吗？', YEL, 1600, 890, 6, .9, 1.2], ['test', '过不去啊', PINK, 90, 410, -12, .6, 1.42], ['rev', '急急急', LIL, 1850, 420, 10, .62, 1.6]];
  const calm = t < .1 ? 0 : 1, y = 640 + Math.sin(t * 40) * 3 * calm;
  let h = rays(960, 620, RED, '#ff6f4d', 22, t * 14);
  const one = ([k, s, col, x, yy, r, z, a], i) => {
    const q = pop(t, a, .22);
    if (q <= 0) return '';
    const mouth = Math.sin(t * 22 + i * 2) > -.2 ? 'yell' : 'o';
    if (narrow) {
      // 两列消息保留说话的人和原句，省掉窗口栏和未读角标。
      const row = [0, 2, 3, 4, 1][Math.floor(i / 2)];
      const face = ch(k, -276, k === 'rev' ? 122 : 85, .55, { eye: 'worry', m: mouth, air: 1 });
      const half = row ? 350 : 304; // 第一行中间给“最忙的是你？”留白。
      const avatar = row && s.length < 7 ? `<clipPath id="msg${i}"><circle cx="-276" cy="0" r="60"/></clipPath><g clip-path="url(#msg${i})">${face}</g>` : '';
      return g(i % 2 ? 1890 - half : 30 + half, 290 + row * 166, q,
        rr(-half, -69, half * 2, 138, 34, W, 10) + avatar + tx(avatar ? 62 : 0, 32, s, 90), Math.sin(t * 24 + i));
    }
    return win(x + Math.sin(t * 31 + i * 2) * 3, yy + Math.cos(t * 27 + i) * 3, z * q, r + Math.sin(t * 24 + i) * 1.4, k, s, col, { n: String(Math.min(99, Math.floor(3 + i * 4 + Math.max(0, t) * (19 + i * 5)))), m: mouth });
  };
  h += m.slice(0, 6).map(one).join('') + m.slice(8).map((q, i) => one(q, i + 8)).join('');
  const lk = [[-1, -.3], [1, -.3], [-1, .3], [1, .4], [0, -1]][Math.floor(t * 5) % 5];
  h += boss(960, y, 1.18 + P(t, 2.6, 3.4) * .1, { eye: 'shock', m: t > 2.6 ? 'yell' : 'wave', look: t > 2.6 ? [0, 0] : lk, messy: 1, l: [-150, 60 + Math.sin(t * 30) * 8], r: [150, 60 - Math.sin(t * 30) * 8], bl: -90, br: 90, head: Math.sin(t * 13) * 5 });
  h += pp('M-80 1090V930Q400 880 960 940T2000 920V1090Z', YEL, 9) + rr(690, 890, 540, 60, 14, W, 8) + rr(720, 852, 480, 44, 12, '#dcd6f2', 8);
  h += m.slice(6, 8).map((q, i) => one(q, i + 6)).join('');
  h += [[770, 500, -24], [1150, 500, 24], [730, 610, -50], [1192, 610, 50]].map(([x, yy, r], i) => g(x, yy, .8 + .4 * Math.abs(Math.sin(t * 12 + i)), pp('M0 0V-44', 'none', 13, W), r)).join('');
  return cam(shake(t, 2.72, 22), h + g(960, 178, 1 + .12 * (1 - P(t, 0, .2)), big(0, 0, '十个 AI 员工', 128)) + title('最忙的是你？', narrow ? 90 : 160, t, c(0, 2) - .08, 340, YEL));
}
/* 1 别人教你管 AI；我们教 AI 带 AI */
function s1(t, narrow) {
  const kick = c(1, 1) + .28, land = c(1, 2) + .28, flip = t > c(1, 2);
  let h = flip ? rays(960, 640, YEL, '#ffd75e', 24, t * 12) : rays(960, 620, '#5b3fd6', '#6a4fe6', 24, t * 5);
  const bx = mix(960, 330, E(t, kick, land)), away = P(t, kick, kick + .5);
  h += zoom(bx, 930, 1, boss(bx, mix(560, 610, P(t, kick, land)), mix(1.35, 1.02, P(t, kick, land)), t < kick ? { eye: 'tired', m: 'flat', messy: 1, look: [Math.sin(t * 5) * .6, .7], l: [-120, 230], r: [120, 230], head: Math.sin(t * 4) * 4 + 4 } : { eye: flip && t > land + .3 ? 'joy' : 'shock', m: flip && t > land + .3 ? 'open' : 'o', messy: !flip, look: [.9, -.2], l: [-160, 120], r: [160, 120], head: -6 })) + floor(flip ? RED : '#3b2a9e', 930);
  const book = g(0, 0, 1, rr(-196, -122, 392, 250, 18, K, 0) + rr(-206, -134, 392, 250, 18, '#35c28f', 9) + pp('M-10-134V116', 'none', 8) +
    (narrow ? tx(-108, -28, '怎么', 82, W) + tx(-108, 65, '管 AI', 82, W) + tx(88, -28, '998', 82, W) + tx(88, 65, '页', 82, W)
      : tx(-108, -20, '怎么', 70, W) + tx(-108, 60, '管 AI', 62, W) + tx(92, -26, '第 998', 46, W) + tx(92, 40, '页', 46, W)));
  if (away < 1) h += g(960 - away * 1300, 800 - Math.sin(away * 3.1) * 520, 1.1 + away * .3, book, -away * 540) + (t < kick ? cc(728, 830, 32, '#ffc79a', 8) + cc(1192, 830, 32, '#ffc79a', 8) : '');
  const leg = t < kick ? P(t, kick - .24, kick) : 1 - P(t, kick + .12, kick + .4);
  if (leg > 0 && t > kick - .24) { const x = mix(2050, 1210, leg); h += hose(2150, 500, x, 800, 120, RED, 70) + g(x, 830, [-3.4, 3.4], pp('M-16-22C-20-6-22 6-14 8H40C50 8 48-8 36-12 24-15 18-18 14-24Z', K, 7) + pp('M-15 5H42', 'none', 9, W), 20); }
  h += burst(1080, 800, t, kick, 260, 12, YEL);
  if (flip) {
    CREW.forEach((k, i) => { const a = land + .45 + i * .1; if (t > a) h += ch(k, 1235 + i * 166, 945, .8 * pop(t, a), { eye: i % 2 ? 'joy' : 'ok', look: [-.8, 0], m: 'open', l: [-120, -60 + Math.sin(t * 16 + i) * 14], bl: -30 }); });
    h += title('教 AI 去带 AI', 190, t, c(1, 2), 250);
    h += ch('lead', 860, 950 + drop(t, land - .24), 1.5, { eye: t < land ? 'shock' : 'cool', m: t < land ? 'yell' : 'smirk', air: t < land, sq: squash(t, land), l: t < land ? [-150, -80] : [-120, 70, 0, 'fist'], r: t < land + .5 ? [150, -80] : [176, -30, -14, 'point'], bl: -26, br: 20 }) + dust(860, 940, t, land, 1.3);
  } else h += title('别人：教你管 AI', 150, t, c(1, 0), 210);
  return cam(shake(t, t > land - .1 ? land : kick, 26), h);
}
/* 2 第一招 */
function s2(t, narrow) {
  const a = c(2, 1) - .15; if (t < a) return stamp(t, c(2, 0) - .12, '第一招', RED, '#ff6f4d');
  const say = c(2, 1), hit = c(2, 2) + .1, jump = c(2, 6) + .05;
  let h = rr(0, 0, 1920, 1080, 0, CREAM, 0) + rays(960, 900, CREAM, '#ffe9c0', 24, t * 5);
  const ground = narrow ? 1030 : 930;
  h += boss(narrow ? 118 : 240, narrow ? 860 : 640, narrow ? .56 : .92, { eye: t > jump ? 'joy' : 'ok', look: [.8, .1], m: t < say + 1.4 ? ['open', 'o', 'smile'][Math.floor(t * 8) % 3] : 'smile', l: [-120, 240], r: [168, 90 + Math.sin(t * 6) * 8], br: 40, head: 4 }) + floor(BLUE, ground - 30);
  h += bub(narrow ? 730 : 390, narrow ? 251 : 390, '做一套 50 家门店的管理系统', narrow ? 90 : 42, pop(t, say + .1), -1);
  const snap = hit - .35;
  h += ch('lead', narrow ? 360 : 610, ground + hop(t, jump, 80), narrow ? .83 : 1.25, { eye: t > snap ? 'cool' : 'ok', look: [t > hit ? .8 : -.8, 0], m: t > jump ? 'open' : 'smirk', l: [-130, 70, 0, 'fist'], r: t > snap - .2 ? [138, -96 + (t > snap ? 14 : 0), 0, 'thumb'] : [130, 70], br: t > snap - .2 ? 30 : -26, sq: squash(t, jump + .4) }) + burst(narrow ? 475 : 785, narrow ? 822 : 640, t, snap, 90, 8, RED);
  const T = [['写代码', '做页面', '挑毛病', '做测试'], ['强模型', '快模型', '强模型', '省钱款'], ['接口设计', '页面排版', '代码审查', '自动测试']], CO = [W, YEL, '#ffb3d1'], at = [c(2, 3), c(2, 4), c(2, 5)];
  const cell = (x, r, label, scale, heading = false) => {
    const w = heading ? 224 : 380;
    return g(x, 430 + r * 140, Math.min(1, scale), rr(-w / 2, -63, w, 126, 16, heading ? K : CO[r], 7) + tx(0, 32, label, 90, heading ? W : K));
  };
  CREW.forEach((k, i) => {
    const b = hit + i * .11, x = narrow ? 540 + i * 390 : 1000 + i * 232, s = narrow ? .79 : .92; if (t < b - .24) return; const hp = hop(t, jump + i * .06, 90);
    h += ch(k, x, ground + drop(t, b - .24) + hp, s, { eye: t < b ? 'shock' : t > jump ? 'joy' : 'ok', look: [-.6, -.2], m: t < b ? 'yell' : t > jump ? 'open' : 'smile', air: t < b, sq: squash(t, b) + squash(t, jump + .4 + i * .06) * .6, l: t > jump ? [-124, -76] : [-120, 66], r: t > jump ? [124, -76] : [120, 66], bl: t > jump ? -26 : 26, br: t > jump ? 26 : -26 }) + dust(x, ground - 10, t, b);
    [2, 1, 0].forEach(r => {
      const scale = pop(t, at[r] + i * .08, .24);
      h += narrow ? cell(x, r, T[r][i], scale)
        : chip(x, 610 - r * 78 + hp * .7, T[r][i], 38, CO[r], scale, K, (i % 2 ? 2 : -2) * (r % 2 ? 1 : -1));
    });
  });
  ['分工', '模型', '技能'].forEach((s, r) => {
    const scale = pop(t, at[r] - .04, .2);
    h += narrow ? cell(218, r, s, scale, true) : chip(850, 610 - r * 78, s, 38, K, scale, W);
  });
  return cam(shake(t, t > jump + .3 ? jump + .42 : hit + .1, 18), h + title('① 一句话，拉起团队', 124, t, a + .12, narrow ? 129 : 180));
}
/* 3 第二招 */
function s3(t, narrow) {
  const a = c(3, 1) - .15; if (t < a) return stamp(t, c(3, 0) - .12, '第二招', BLUE, '#5677ff');
  if (t >= c(3, 6) - .18) return s3c(t, narrow); if (t >= c(3, 4) - .16) return s3b(t, narrow);
  const nod = t < a + 1 ? Math.abs(Math.sin((t - a) * 7)) * 22 : 0, tea = E(t, a + 1.2, a + 1.7), sip = tea * (.5 + .5 * Math.sin((t - a) * 2.6));
  let h = rr(0, 0, 1920, 1080, 0, CREAM, 0) + rr(0, 0, 640, 1080, 0, SKY, 0) + rr(-10, 880, 650, 230, 0, '#ff9ec6', 9) + rr(645, 880, 1290, 230, 0, YEL, 9) + pp('M640-10V1090', 'none', 9);
  h += pp('M70 900Q40 600 190 560H380Q500 600 480 900Z', '#7c5cff', 9);
  const cx = mix(210, 120, sip), cy = mix(150, 76, sip);
  h += boss(300, 560 + nod * .6, .98, { eye: tea > .5 ? 'joy' : 'ok', look: [.7, 0], m: tea > .5 && sip > .7 ? 'o' : 'smile', l: [-176, 150], r: [cx, cy], bl: 50, br: -60, head: nod * .25, front: '' });
  if (tea > 0) h += g(300 + (cx + 6) * .98, 560 + (cy - 18) * .98, tea, rr(-34, -40, 74, 78, 14, W, 8) + pp('M40-22q34 2 24 28-8 16-26 12', 'none', 9) + pp(`M-10-66q${12 * Math.sin(t * 6)}-14 0-28M16-66q${-12 * Math.sin(t * 6)}-14 0-28`, 'none', 7, W));
  h += pp('M70 900Q60 800 190 800H400Q500 800 480 900Z', '#9a80ff', 9) + bub(330, 350, '行，开工！', narrow ? 90 : 60, pop(t, a + .25) * (1 - P(t, a + 1.9, a + 2.05)), -1);
  h += pp('M1000 280H1960', 'none', 34) + pp('M1000 280H1960', 'none', 18, W);
  const NM = ['收银', '库存', '会员', '看板', '报表', '排班', '权限', '对账', '巡店', '订货', '发票', '导出'], CC = [RED, BLUE, LIL, PINK, SKY]; let n = 0;
  for (let i = -1; i < 14; i++) {
    const ti = c(3, 2) - 1.41 + i * .47, x = 1420 + (t - ti) * (narrow ? 450 : 400);
    if (t >= ti && i >= 0) n++;
    if (x < (narrow ? 1140 : 1040) || x > 2020) continue;
    const ok = t >= ti, label = NM[(i + 12) % 12];
    const card = narrow ? rr(-99, -48, 198, 112, 14, ok ? YEL : W, 8) + (x < 1820 ? tx(0, 40, label, 90) : '')
      : rr(-76, -46, 152, 104, 14, ok ? CC[(i + 5) % 5] : '#c9c3de', 8) + tx(0, 24, label, 46, W);
    h += g(x, 358, pop(x, narrow ? 1140 : 1040, 60), pp('M0-78V-46', 'none', 8) + card + (ok ? g(66, narrow ? -62 : -40, pop(t, ti, .2), cc(0, 0, 28, W, 7) + pp('M-12 1l9 9 15-18', 'none', 9, RED)) : ''), Math.sin(t * 5 + i) * 3);
  }
  const wv = Math.sin(t * 9);
  h += ch('lead', 850, 900, 1.35, { eye: 'ok', look: [.8, 0], m: ['open', 'smile', 'o'][Math.floor(t * 6) % 3], l: [-130, 60, 0, 'fist'], r: [172, -40 + wv * 26, -12, 'point'], br: 20, tilt: 3 + wv * 2 });
  const seat = (k, x, col, s, i) => { const w = Math.sin(t * 24 + i * 2) * 12, y = k === 'test' ? 850 : 825; return ch(k, x, y, .98, { eye: k === 'page' ? 'joy' : 'ok', look: [0, .8], m: 'smile', l: [-60, 104 + w, 0, 'fist'], r: [60, 104 - w, 0, 'fist'], bl: 34, br: -34, tilt: Math.sin(t * 12 + i) * 2 }) + rr(x - 128, 800, 256, 26, 10, W, 8) + rr(x - 108, 826, 216, 74, 0, col, 8) + g(x, 790, .82, pp('M-46-30H46L54 12H-54Z', '#dcd6f2', 8) + cc(0, -8, 8, col, 0)) + chip(x, narrow ? 510 : k === 'test' ? 494 : 520, s, narrow ? 90 : 34, W); };
  h += seat('dev', 1180, '#6d89ff', '在写', 0) + seat('page', 1470, YEL, '在画', 1) + seat('test', 1755, PINK, '在测', 2);
  const kk = 1 + .25 * Math.max(0, 1 - ((t - (c(3, 2) - 1.41)) % .47 + .47) % .47 * 6) * (n > 0 ? 1 : 0);
  if (n) h += narrow ? chip(858, 366, `已交 ${n} 件`, 90, K, Math.min(1.08, kk), W, -3) : chip(830, 420, `已交 ${n} 件`, 54, RED, kk, W, -3);
  return h + title('你点头', 104, t, a + .2, 200, W, 320) + title('② 它带队一直干', 116, t, c(3, 1) + .7, 170, W, 1280);
}
function s3b(t, narrow) {
  const a = c(3, 4) - .16, b1 = a + .3, b2 = a + .72, push = c(3, 5) + .12, fall = P(t, push, push + .32) ** 2 * 88;
  let h = rays(1130, 640, '#5b3fd6', '#6a4fe6', 26, t * 6) + floor(YEL);
  const run = k => k < 0 ? 1 : Math.abs(Math.cos(k)), dx = t < b2 + .1 ? 700 - 190 * Math.abs(Math.sin((t - b1) / (b2 - b1) * Math.PI)) - 200 * (1 - P(t, a - .1, b1)) : mix(700, 390, E(t, b2 + .1, b2 + .4));
  const br = [0, 1, 2, 3, 4, 5].map(r => [0, 1].map(q => rr(-112 + q * 112 - (r % 2 ? 28 : 0) * (q ? 1 : 0), -104 - r * 96, q ? 112 + (r % 2 ? 28 : 0) : 112 - (r % 2 ? 28 : 0), 96, 6, (r + q) % 2 ? '#ff8a5c' : '#ff7446', 8)).join('')).join('');
  h += g(1090, 906, 1, `<g transform="translate(-112 0)">${br}</g>` + tx(-112, -270, '报错', 84, W, 900, 'middle', `stroke="${K}" stroke-width="18" paint-order="stroke" stroke-linejoin="round"`), fall);
  h += dust(1350, 900, t, push + .32, 1.8);
  const done = t > push + .3;
  h += ch('dev', dx, 930 + (done ? hop(t, push + .36, 90) : 0), 1.3, { eye: done ? 'joy' : t > b1 ? 'dizzy' : 'mad', m: done ? 'open' : 'wave', tilt: t < b2 ? 8 : 0, sq: squash(t, b1) * .6 + squash(t, b2) * .6, l: [-122, done ? -80 : 80], r: [130, done ? -80 : 60], bl: done ? -26 : 26, br: done ? 26 : -26 }) + burst(870, 720, t, b1, 130, 8, YEL) + burst(870, 720, t, b2, 130, 8, YEL);
  const lx = mix(-260, 790, out(P(t, b2 + .2, push))); if (t > b2 + .2) h += ch('lead', lx, 950, 1.55, { eye: done ? 'cool' : 'mad', look: [.8, 0], m: done ? 'smirk' : 'yell', l: [-120, 70, 0, 'fist'], r: [t > push - .1 ? 178 : 120, 6, 0, done ? 'thumb' : 'open'], br: 10, tilt: t < push ? 8 : 3 });
  h += bub(narrow ? 435 : 520, narrow ? 367 : 480, '试了 2 次，过不去', narrow ? 90 : 46, pop(t, b2 + .02, .2) * (1 - P(t, push, push + .12)), 1);
  return cam(shake(t, t > push ? push + .32 : t > b2 ? b2 : b1, t > push ? 28 : 14), h + (t > c(3, 5) ? title('卡住了？领导解决', 136, t, c(3, 5), 200) : ''));
}
function s3c(t, narrow) {
  const a = c(3, 6) - .18, k = i => pop(t, a + .1 + i * .14); let h = rays(960, 600, SKY, '#74d3ff', 24, t * 6);
  h += pp('M420 700H820', 'none', 44) + pp('M420 700H820', 'none', 26, YEL) + pp('M1080 700H1300', 'none', 34) + pp('M1080 700H1300', 'none', 16, W);
  for (let i = 0; i < 3; i++) { const q = ((t * .9 + i / 3) % 1); h += cc(mix(430, 830, i % 2 ? 1 - q : q), 700, 15, RED, 6); }
  for (let i = 0; i < 4; i++) { const q = ((t * 1.7 + i / 4) % 1); h += cc(mix(1090, 1290, i % 2 ? 1 - q : q), 700, 10, BLUE, 5); }
  h += boss(290, 650, .95 * k(0), { eye: 'joy', m: 'open', l: [-130, 230], r: [150, 200] }) + floor(CREAM);
  CREW.forEach((q, i) => { h += ch(q, 1400 + (i % 2) * 280, i < 2 ? 640 : 930, .86 * pop(t, a + .4 + i * .09), { eye: 'ok', look: [-.8, 0], m: i % 2 ? 'smile' : 'open', sq: Math.sin(t * 11 + i) * .02, air: i < 2 }); });
  h += ch('lead', 950, 940, 1.5 * k(1), { eye: 'ok', look: [Math.sin(t * 5) > 0 ? .8 : -.8, 0], m: ['open', 'smile', 'o'][Math.floor(t * 7) % 3], l: [-150, 30], r: [150, 30], bl: 10, br: -10 });
  const phone = narrow ? rr(-228, -122, 456, 244, 28, W, 9) + tx(0, -23, '你的手机', 90) + tx(0, 84, '0 条打扰', 98, '#c92816')
    : rr(-150, -80, 300, 160, 28, W, 9) + tx(0, -14, '你的手机', 40) + tx(0, 48, '0 条打扰', 56, RED);
  h += g(560, narrow ? 390 : 440, pop(t, a + .9), phone, -5);
  return h + title('你只跟它一个说话', 136, t, a + .1, 200);
}
/* 4 要花钱吗 */
function s4(t) {
  const a = c(4) - .27, q = c(4, 1), tl = talk(t, c(4), ce(4, 1)); let h = rays(700, 700, SKY, '#74d3ff', 24, t * 5) + floor(PINK, 930);
  for (let i = 0; i < 9; i++) { const y = ((t * 420 + i * 173) % 1500) - 150; h += t > q - .1 ? g(1040 + (i * 211) % 860, y, .8, `<ellipse cx="0" cy="0" rx="${10 + 40 * Math.abs(Math.sin(t * 5 + i))}" ry="50" fill="${YEL}" stroke="${K}" stroke-width="8"/>`, 0) : ''; }
  h += ch('lead', 520, 960, 2.05, { eye: 'worry', look: [.4, -.2], m: tl || 'wave', l: [-118, 86, 0, 'fist'], r: [186, 10, 0], br: 10, tilt: Math.sin(t * 6) * 2.5 });
  h += g(1340, 560, pop(t, a + .15), rr(-400, -240, 830, 520, 40, K, 0) + rr(-420, -262, 830, 520, 40, W, 10) + tx(-5, -120, '人手不够', 104) + (t > q - .05 ? g(-5, 10, slam(t, q - .05), tx(0, 0, '要花钱加人吗？', 100, RED)) : '') + rr(-350, 78, 320, 130, 30, '#e6e1f5', 9) + tx(-190, 168, '要', 84) + rr(20, 78, 320, 130, 30, YEL, 9) + tx(180, 168, '不要', 84), 2 + Math.sin(t * 5));
  return h;
}
function s5(t) {
  const a = c(5); const z = mix(.7, 1, out(P(t, a - .12, a + .08))) + P(t, a, a + 1) * .06;
  let h = rays(960, 760, RED, '#ff7a55', 28, t * 40) + boss(960, 740, 2.4 * z, { eye: 'mad', m: t < ce(5) + .1 ? 'yell' : 'flat', messy: 1, l: [-150, 60], r: [150, 60], bl: -80, br: 80, head: Math.sin(t * 60) * 2 });
  return cam(shake(t, a + .04, 40), h + title('不要！', 330, t, a - .02, 340, YEL, 1050));
}
/* 6 第三招 */
function s6(t, narrow) {
  const a = c(6, 1) - .15; if (t < a) return stamp(t, c(6, 0) - .12, '第三招', '#7c4dff', '#9168ff');
  const d = c(6, 2), cx = c(6, 3), mu = c(6, 4) + .25, TK = ['接口', '页面', '测试', '文档', '数据', '审查'];
  let h = rays(960, 900, t > mu - .3 ? SKY : YEL, t > mu - .3 ? '#74d3ff' : '#ffd75e', 24, t * 8) + floor(RED);
  const call = t < d + .2;
  h += ch('lead', 270, 940 + hop(t, mu + .1, 60), 1.3, { eye: call ? 'mad' : 'joy', look: [.8, 0], m: call ? talk(t, a, d) || 'yell' : 'open', l: [-124, 60, 0, 'fist'], r: call ? [150, -60 + Math.sin(t * 20) * 16, -20, 'point'] : [140, -70, 0, 'thumb'], br: 20, tilt: call ? 5 : 0 });
  if (t < d - .05) h += g(1180, 620, slam(t, c(6, 1)), g(0, 0, 1, rr(-400, -150, 800, 290, 36, W, 12) + tx(0, 70, '不加钱', 230, RED)), -6);
  TK.forEach((s, i) => {
    const b = d + i * .13, x = narrow ? 485 + i * 201 : 620 + i * 168; if (t < d - .12) return; const up = t < b ? 0 : bk(P(t, b, b + .34)), y = 930 + mix(230, 0, up) + hop(t, mu + .12 + i * .04, 60), w = Math.sin(t * 9 + i * 1.3);
    h += `<ellipse cx="${x}" cy="925" rx="74" ry="17" fill="${K}"/>`;
    const color = [W, YEL, PINK][i % 3];
    const sign = narrow ? rr(-96, -58, 192, 116, 12, color, 8) + tx(0, 32, s, 90) : rr(-70, -44, 140, 84, 12, color, 8) + tx(0, 15, s, 46);
    if (t >= b) h += `<clipPath id="hole${i}"><path d="M${x - 200} 0H${x + 200}V928H${x - 200}Z"/></clipPath><g clip-path="url(#hole${i})">` + ch('dot', x, y, .92, { eye: 'ok', look: [w * .5, -.5], m: i % 2 ? 'open' : 'smile', l: [-56, -106 + w * 6, 0, 'fist'], r: [56, -106 + w * 6, 0, 'fist'], bl: -34, br: 34, air: 1 }) + g(x, y - 284 + w * 5, 1, sign, w * 3) + '</g>' + dust(x, 920, t, b, .7);
  });
  if (t > d) h += chip(1040, 312, 'ChatGPT Dot', narrow ? 90 : 50, K, pop(t, d + .3), W) + g(1040, narrow ? 475 : 440, slam(t, d + .75), tx(0, 0, '6 个 GPT-6.2 Astra 一起上', narrow ? 90 : 80, W, 900, 'middle', `stroke="${K}" stroke-width="20" paint-order="stroke" stroke-linejoin="round"` + (narrow ? ' textLength="995" lengthAdjust="spacingAndGlyphs"' : '')));
  if (t > cx - .1) {
    const box = narrow ? rr(-238, -154, 476, 306, 28, W, 9) + tx(-5, -56, 'Codex 额度', 90, K, 900, 'middle', 'textLength="440" lengthAdjust="spacingAndGlyphs"') : rr(-190, -96, 370, 190, 28, W, 9) + tx(-5, -44, 'Codex 额度', 42);
    const meter = rr(-150, -22, 270, 60, 12, '#e6e1f5', 7) + rr(122, -6, 18, 28, 5, K, 0) + [0, 1, 2, 3, 4].map(i => rr(-143 + i * 52, -15, 46, 46, 6, '#2fc58a', 0)).join('');
    h += g(270, narrow ? 381 : 430, pop(t, cx - .05), box + meter + tx(-5, narrow ? 121 : 82, '一格没动', narrow ? 90 : 40, narrow ? '#c92816' : RED), -4);
  }
  if (t > mu - .55) {
    const k = out(P(t, mu - .55, mu)), x = mix(2200, 1745, k), y = mix(-200, 940, k * k) + hop(t, mu + .1, 90);
    const sign = narrow ? rr(-149, -66, 298, 132, 20, YEL, 9) + tx(0, 32, '免费版', 90) : rr(-130, -62, 260, 116, 20, YEL, 9) + tx(0, 20, '免费版', 68);
    h += ch('muse', x, y, 1.3, { eye: 'joy', m: 'open', air: t < mu, sq: squash(t, mu), tilt: (1 - k) * -40, l: [-104, -92, 0, 'fist'], r: [104, -92, 0, 'fist'], bl: -20, br: 20 }) + g(x, y - 400, 1, sign, Math.sin(t * 8) * 4) + dust(1745, 930, t, mu, 1.2) + chip(x, y - (narrow ? 550 : 505), 'Muse', narrow ? 90 : 46, K, pop(t, mu + .1), W);
  }
  h += title('③ 不加钱，照样扩团队', 120, t, a + .1, 190);
  if (!narrow && t > d) h += tx(1880, 54, 'Dot 需要能用它的 ChatGPT 套餐', 24, W, 700, 'end', `stroke="${K}" stroke-width="6" stroke-linejoin="round" paint-order="stroke"`);
  return cam(shake(t, t > mu - .1 ? mu : d + .1, 20), h);
}
/* 7 真实项目 */
function s7(t, narrow) {
  const a = c(7), b = c(7, 1), n = c(7, 2), z = c(7, 3); let h = rays(960, 520, '#211c48', '#2a2459', 26, t * 4) + floor('#4a3fa0');
  if (t < b - .1) return cam(shake(t, a + .08, 26), h + g(960, 620, slam(t, a - .08), big(0, 0, '不是吹的', 330, YEL, 'middle', K, 40), -4));
  const X = [190, 450, 1470, 1730], all = [...X, 1235], fast = P(t, n - .2, n + .8);
  for (let i = 0; i < 16; i++) { const f = (t * (.55 + fast * .5) + i * .271) % 1, r = Math.floor(t * (.55 + fast * .5) + i * .271) + i * 3, p = all[r % 5], q = all[(r + 1 + i % 3) % 5]; if (i > 3 + fast * 12 || p === q) continue; const x = mix(p, q, f), y = 640 - Math.sin(f * Math.PI) * (200 + (i % 4) * 90); h += g(x, y, .8, rr(-44, -28, 88, 56, 8, [W, YEL, PINK, SKY][i % 4], 6) + pp('M-26-8H26M-26 8H8', 'none', 6), Math.sin(t * 6 + i) * 18); }
  CREW.forEach((k, i) => { h += ch(k, X[i], 930, .95 * pop(t, b + i * .08), { eye: 'ok', look: [Math.sin(t * 7 + i * 2), -.5], m: i % 2 ? 'smile' : 'open', l: [-122, Math.sin(t * 13 + i) * 70], r: [122, -Math.sin(t * 13 + i) * 70], bl: 4, br: -4 }); });
  h += ch('lead', 1200, 940, 1.15 * pop(t, b + .3), { eye: 'cool', look: [t > z ? -.8 : .5, 0], m: 'smirk', l: t > z ? [-40, 40, -60, 'point'] : [-126, 60, 0, 'fist'], bl: 40, r: [128, -40 + Math.sin(t * 9) * 26, 0, 'point'], br: 20 });
  h += title('来自一个真实项目', 116, t, b, 180);
  if (t > n - .05) { const v = Math.floor(100 * out(P(t, n, n + 1.05))); h += g(960, 420, pop(t, n - .1, .2), rr(-400, -180, 800, 370, 44, '#151138', 10, `style="stroke:${YEL}"`)) + g(960, 470, slam(t, n - .05), big(0, 0, v + (v >= 100 ? '+' : ''), 270, YEL, 'middle', K, 34)) + g(960, 570, pop(t, n + .2), tx(0, 0, '一天的派活条数', narrow ? 90 : 58, W, 900, 'middle', `stroke="${K}" stroke-width="18" paint-order="stroke" stroke-linejoin="round"`)); }
  if (t > z - .1) { const k = pop(t, z - .05), br = Math.sin(t * 3) * 6; h += g(800, 940, k, rr(-210, -250, 40, 250, 14, '#8a5a3c', 9) + g(-90, -150 + br * .3, .72, `<clipPath id="bed"><path d="M-300-300H300V190H-300Z"/></clipPath><g clip-path="url(#bed)">` + boss(0, 0, 1, { eye: 'shut', m: 'o', head: -14, l: [-90, 200], r: [90, 200] }) + '</g>') + pp(`M-200-10V${-70}Q-60 ${-130 + br} 60 ${-100 + br}T230-60V-10Z`, PINK, 9)) + [0, 1, 2].map(i => { const f = (t * .6 + i / 3) % 1; return g(790 + f * 90, 720 - f * 130, .5 + f * .7, big(0, 0, 'Z', 70, SKY, 'middle', K, 14), 12, 1 - f); }).join(''); }
  return narrow ? h : h + tx(1880, 54, '数字来自该项目的派活记录', 24, W, 700, 'end', 'opacity=".75"');
}
/* 8 入学 */
function s8(t, narrow) {
  const a = c(8), fr = c(8, 1), se = c(8, 2), fin = c(8, 3) - .12, gulp = a + 1.0;
  if (t < fin) {
    let h = rays(960, 640, t > se - .1 ? LIL : RED, t > se - .1 ? '#b89fff' : '#ff6f4d', 24, t * 9) + floor(YEL, 930);
    const eat = P(t, a + .25, gulp), op = t < gulp;
    h += ch('lead', 960, 950 + hop(t, gulp + .15, 90), 1.75, { eye: op ? 'ok' : t < gulp + .15 ? 'shut' : 'joy', look: [-.9, -.2], m: op ? 'yell' : t < gulp + .2 ? 'flat' : 'open', sq: op ? 0 : squash(t, gulp) + squash(t, gulp + .55) * .5, l: op ? [-150, 40] : [-140, -84, 0, 'thumb'], bl: op ? 26 : -26, r: op ? [150, 40] : [140, -84, 0, 'thumb'], br: op ? -26 : 26 });
    if (eat < 1) { const k = eat ** 2; h += g(mix(narrow ? 545 : 430, 960, k), mix(430, 720, k), pop(t, a - .1) * mix(narrow ? 1.45 : 1, .06, k), rr(-330, -76, 660, 150, 36, W, 10) + tx(0, 22, '去 BotSchool 上学！', 64), mix(-6, 30, k)); }
    h += burst(960, 660, t, gulp + .1, 420, 16, YEL);
    if (t < se - .05) h += t > fr - .1 ? g(400, 560, slam(t, fr), cc(0, 0, 178, W, 12) + tx(0, 50, '免费', 140, RED), -12) + g(1520, 560, slam(t, fr + .62), cc(0, 0, 178, W, 12) + tx(0, 50, '开源', 140, BLUE), 12) : '';
    else { const s = 'botschool', n = Math.floor(P(t, se + .35, ce(8, 2)) * 9.01); h += g(960, 385, pop(t, se - .05), rr(-620, -84, 1240, 180, 90, K, 0) + rr(-634, -100, 1240, 180, 90, W, 12) + g(-540, -14, 1, cc(0, 0, 32, 'none', 13) + pp('M24 24L48 48', 'none', 15)) + tx(-450, 28, s.slice(0, n) + (Math.sin(t * 14) > 0 ? '|' : ''), 112, K, 900, 'start') + chip(narrow ? 398 : 450, -10, 'GitHub', narrow ? 90 : 56, K, 1, W)); }
    return cam(shake(t, t > fr + .5 ? fr + .7 : fr + .1, 14), h + title(t < se - .05 ? '入学只要一句话' : 'GitHub 搜 BotSchool', 136, t, t < se - .05 ? a - .05 : se - .05, 200));
  }
  const L = [['muse', 170, 860, 1.02], ['dot', 1795, 880, .92], ['test', 432, 880, 1.1], ['rev', 1572, 880, 1.08], ['page', 700, 905, 1.08], ['dev', 1318, 900, 1.12], ['lead', 1005, 945, 1.52]];
  let h = rays(960, 600, YEL, '#ffd458', 24, t * 8) + pp('M-20 850H1940V1100H-20Z', CREAM, 9);
  L.forEach(([k, x, y, s], i) => { const b = fin + (6 - i) * .07, w = Math.sin(t * 11 + i), hh = -Math.abs(Math.sin((t - fin) * 5.2 + i * .5)) * 26 * (1 - P(t, END - .9, END - .5)); if (t > b) h += ch(k, x, y - 14 + hh, s * pop(t, b), { eye: k !== 'dot' && (Math.floor(t * 1.1 + i * .37) % 3 === 0) ? 'joy' : 'ok', look: [(960 - x) / 1400, 0], m: 'open', r: [k === 'rev' ? 104 : k === 'dot' ? 92 : 132, -78 + w * 8, w * 16], br: 26, l: i % 2 ? [k === 'rev' ? -104 : k === 'dot' ? -92 : -128, 66] : [k === 'dot' ? -92 : -132, -70 - w * 8, w * 16], bl: i % 2 ? 26 : -26 }); });
  for (let i = 0; i < 46; i++) { const y = ((t - fin) * (260 + i % 5 * 60) + i * 97) % 1250 - 120; if (t - fin > .1) h += g((i * 157) % 1920 + Math.sin(t * 3 + i) * 24, y, 1, rr(-11, -7, 22, 14, 3, [RED, BLUE, PINK, LIL, W][i % 5], 4), t * 200 + i * 40); }
  h += title('让你的 bot 学会带团队', 146, t, fin + .1, 210);
  const enter = pop(t, fin + .7);
  return cam(shake(t, fin + .2, 18), h + chip(960, narrow ? 353 : 330, 'github.com/shiyimingcqu/botschool', narrow ? 90 : 46, W, narrow ? Math.min(1, enter) : enter));
}
const CUT = [c(1) - .22, c(2) - .18, c(3) - .18, c(4) - .27, c(5) - .13, c(6) - .2, c(7) - .24, c(8) - .22], SC = [s0, s1, s2, s3, s4, s5, s6, s7, s8];
const HARD = new Set([4]), SOFT = [c(2, 1) - .15, c(3, 1) - .15, c(6, 1) - .15, c(3, 4) - .16, c(3, 6) - .18];
const wipe = (t, a, col) => { const k = (t - a) / .17; if (Math.abs(k) >= 1) return ''; const x = -k * 2500; return `<path d="M${x - 260} -20H${x + 2000}L${x + 2260 - 80} 1100H${x - 80}Z" transform="translate(-60 0)" fill="${col}" stroke="${K}" stroke-width="12"/>`; };
// 三张招式字卡和“不要！”只用画面大字。另有五句与大标题逐字相同，窄屏不再重复。
const cards = [c(2), c(3), c(5), c(6)];
const headings = [c(1, 2), c(4, 1), c(7), c(8), c(8, 2)];
const captions = CUES.flatMap((cues, i) => cues.map(([start, end, text], j) => ({
  start: start - .05,
  end: Math.min((cues[j + 1]?.[0] ?? end + .3) - .05, end + .35),
  text, color: i === 4 ? YEL : W,
  card: cards.includes(start), heading: headings.includes(start)
})));
const NOTE = `<text x="40" y="54" font-size="24" font-weight="700" fill="${W}" stroke="${K}" stroke-width="6" stroke-linejoin="round" paint-order="stroke">动画演示，非实际运行画面</text>`;
function draw(t, narrow = false) {
  let i = 0; while (i < CUT.length && t >= CUT[i]) i++;
  let h = SC[i](t, narrow); CUT.forEach((a, k) => { if (!HARD.has(k)) h += wipe(t, a, [YEL, BLUE, RED, PINK, W, YEL, W, YEL][k]); }); SOFT.forEach((a, k) => { h += wipe(t, a, [CREAM, YEL, W, LIL, SKY][k]); });
  const cue = captions.find(line => line.start <= t && t < line.end);
  return { svg: narrow ? h : h + NOTE, cue };
}
return { draw, duration: END };
})();
