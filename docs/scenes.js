/*
 * BotSchool 介绍页第 02、03 段小人场景
 * =====================================
 * 小人全部来自 cast.js（ch / g / rr / cc / pp / tx 等），本文件不重画小人，
 * 不用外部图片、字体和库。
 *
 * 怎么放进页面
 * ------------
 * 1. 页面里先加载 cast.js，再加载本文件（顺序不能反）：
 *      <script src="cast.js"></script>
 *      <script src="scenes.js"></script>
 * 2. 在第 02 段放第一幅（建议放在左栏文字下方），第 03 段放第二幅
 *    （建议放在介绍文字之后、两张卡片之前）：
 *
 *      <figure class="bs-scene" data-bs-scene="wall" role="img"
 *        aria-label="动画演示：开发小人撞上写着“报错”的砖墙，领导小人赶来把墙推倒，开发小人高兴地跳起来。">
 *        <div class="bs-stage" aria-hidden="true"></div>
 *        <figcaption>动画演示</figcaption>
 *      </figure>
 *
 *      <figure class="bs-scene" data-bs-scene="team" role="img"
 *        aria-label="动画演示：六个 Dot 小黑球各举着一件活，Muse 举着“免费版”牌子加入团队，大家一起庆祝。">
 *        <div class="bs-stage" aria-hidden="true"></div>
 *        <figcaption>动画演示</figcaption>
 *      </figure>
 *
 * 3. 不用再写别的代码：本文件会自动挂载页面上所有 [data-bs-scene]，
 *    并注入它需要的样式。样式只作用于 .bs-scene，不改页面其他部分。
 *
 * 行为
 * ----
 * - 每幅约 6 秒一轮循环；滚到看得见才动，滚走或切到后台标签页就暂停，
 *   回来从暂停处接着播，不跳帧。
 * - 系统设了“减少动态效果”时，停在最好看的一帧（墙已推倒、大家庆祝）。
 * - 宽度自适应（最大 680px），手机上不横滑；浅色、深色背景都能看。
 * - 手动控制（一般用不上）：BotSchoolScenes.mountAll() 重新扫描挂载；
 *   每个已挂载元素上有 el.bsScene.setTime(秒) / .play() / .pause()。
 */
"use strict";
(function () {
  var DURATION = 6;                 // 一轮秒数
  var BEST = { wall: 4.95, team: 4.95 }; // 减少动态效果时停的帧
  var FRAME_MS = 1000 / 30;         // 约 30 帧/秒，够顺也省电
  var english = document.documentElement.lang === "en";

  /* ---------- 小工具 ---------- */
  function bsClamp(k) { return Math.max(0, Math.min(1, k)); }
  function bsSeg(t, a, b) { return bsClamp((t - a) / (b - a)); }
  function bsMix(a, b, k) { return a + (b - a) * k; }
  function bsIo(k) { return k * k * (3 - 2 * k); }              // 缓入缓出
  function bsOut(k) { return 1 - Math.pow(1 - k, 3); }          // 缓出
  function bsBack(k) {                                          // 弹出带过冲
    if (k <= 0) return 0; if (k >= 1) return 1;
    return 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2);
  }
  function bsHop(t, a, d, h) {                                  // 跳一下的高度
    var k = bsSeg(t, a, a + d);
    return -h * 4 * k * (1 - k);
  }
  function bsSquash(t, a) {                                     // 落地压扁回弹
    if (t < a) return 0;
    return 0.3 * Math.exp(-(t - a) * 9) * Math.cos((t - a) * 26);
  }

  /* ---------- 共用小部件（只用 cast.js 的画笔） ---------- */
  function bsBackdrop(cx, cy, r, col) {
    return cc(cx, cy, r, col, 0, 'opacity=".32"') +
      cc(cx - r * 0.72, cy - r * 0.55, r * 0.16, col, 0, 'opacity=".4"') +
      cc(cx + r * 0.8, cy + r * 0.42, r * 0.11, col, 0, 'opacity=".4"');
  }
  function bsGround(y) {
    return pp("M26 " + y + "H694", "none", 7) +
      pp("M70 " + (y + 16) + "H300M430 " + (y + 16) + "H650", "none", 5, K, 'opacity=".18"');
  }
  function bsStar(x, y, s, col, o) {
    if (o <= 0) return "";
    return g(x, y, s, pp("M0-26L6-6 26 0 6 6 0 26-6 6-26 0-6-6Z", col, 4), 0, o);
  }
  function bsDust(x, y, t, a, s) {
    var k = bsSeg(t, a, a + 0.5);
    if (k <= 0 || k >= 1) return "";
    var h = "";
    [-1, 1].forEach(function (d) {
      [0, 1, 2].forEach(function (i) {
        h += cc(x + d * (34 + i * 26 + k * 74) * s, y - i * 8 * s - k * 20,
          (17 - i * 3) * s * (1 - k), W, 5, 'opacity="' + (0.9 - k * 0.5) + '"');
      });
    });
    return h;
  }
  function bsBurst(x, y, t, a, r) {
    var k = bsSeg(t, a, a + 0.38);
    if (k <= 0 || k >= 1) return "";
    var h = "";
    for (var i = 0; i < 8; i++) {
      h += g(x, y, 1, pp("M0 " + (-r * (0.45 + k * 0.55)) + "V" + (-r * (0.68 + k * 0.72)),
        "none", 9 * (1 - k) + 2, YEL), i * 45 + 12, 1 - k * 0.6);
    }
    return h;
  }
  function bsCard(x, y, w, h, label, size, col, rot, o) {
    return g(x, y, 1, rr(-w / 2, -h / 2, w, h, 13, col, 7) + tx(0, size * 0.36, label, size), rot || 0, o == null ? 1 : o);
  }

  /* ---------- 02：撞墙，领导推倒 ---------- */
  function bsWallScene(t) {
    var GY = 340;                       // 地面
    var h = bsBackdrop(516, 168, 148, YEL) + bsBackdrop(150, 120, 74, SKY) + bsGround(GY);

    /* 砖墙：3 列 × 6 行，推倒时逐块散落 */
    var wallX = 448, wallW = 144, brickW = 48, brickH = 34, rows = 7;
    var wallTop = GY - rows * brickH;   // 102
    var lean = bsIo(bsSeg(t, 3.0, 3.5)) * 4.5 + (t > 3.0 && t < 3.5 ? Math.sin(t * 46) * 0.7 : 0);
    var pivotX = wallX + wallW / 2;
    var bricks = "";
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < 3; c++) {
        var i = r * 3 + c;
        var sx = wallX + c * brickW + brickW / 2;
        var sy = wallTop + r * brickH + brickH / 2;
        /* 先算被推倾斜后的位置，散落从这里开始，不跳 */
        var rad = lean * Math.PI / 180, dx = sx - pivotX, dy = sy - GY;
        var lx = pivotX + dx * Math.cos(rad) - dy * Math.sin(rad);
        var ly = GY + dx * Math.sin(rad) + dy * Math.cos(rad);
        var fallAt = 3.5 + (rows - 1 - r) * 0.035 + c * 0.045;
        var k = bsSeg(t, fallAt, fallAt + 0.55);
        var txp = 478 + c * 62 + (r % 2) * 24 + ((i * 37) % 29 - 14);
        var typ = GY - 15 - ((r + c) % 2) * 25 - (c === 1 ? 8 : 0);
        var x = bsMix(lx, txp, bsIo(k));
        var y = bsMix(ly, typ, k * k);
        var rot = bsMix(lean, ((i * 53) % 71) - 35, bsIo(k));
        bricks += g(x, y, 1,
          rr(-brickW / 2, -brickH / 2, brickW, brickH, 5, (r + c) % 2 ? "#ff8a5c" : "#ff7446", 5), rot);
      }
    }
    /* 报错牌：挂在墙上，墙倒后落在砖堆上，字还读得清 */
    var pk = bsSeg(t, 3.52, 4.12);
    var plateX = bsMix(pivotX + Math.sin(lean * Math.PI / 180) * 112, 566, bsIo(pk));
    var plateY = bsMix(GY - 126, GY - 34, pk * pk) + (pk > 0 && pk < 1 ? -Math.sin(pk * Math.PI) * 10 : 0);
    var plate = g(plateX, plateY, bsMix(1, 0.86, pk),
      rr(-76, -38, 152, 76, 14, YEL, 8) + tx(0, 17, english ? "Error" : "报错", 48, RED) +
      cc(-62, -24, 5, K, 0) + cc(62, -24, 5, K, 0),
      bsMix(-3 + lean, -13, bsIo(pk)));
    /* 推墙时墙面的裂纹 */
    var crack = (t > 3.08 && t < 3.62)
      ? pp("M486 168l22 30-14 24 26 30M556 150l-16 34 20 22-12 34", "none", 5, K,
          'opacity="' + Math.min(0.75, (t - 3.08) * 2.4) + '"')
      : "";

    /* 开发小人 */
    var devX, devY = GY - 8, devO;
    var runK = bsSeg(t, 0.45, 1.25);
    if (t < 0.45) {                     // 先看一眼墙
      devX = 168;
      devO = { eye: "worry", look: [0.8, -0.1], m: "flat", tilt: 2 };
    } else if (t < 1.25) {              // 冲过去
      devX = bsMix(168, 372, runK * runK * 0.35 + runK * 0.65);
      var st = Math.sin(t * 17);
      devO = {
        eye: "mad", look: [0.9, 0], m: "flat", tilt: 7,
        feet: [[-34 + st * 30, -Math.max(0, st) * 16], [34 - st * 30, -Math.max(0, -st) * 16]],
        l: [-118, 40 - st * 34, 0, "fist"], r: [128, 30 + st * 34, 0, "fist"], bl: 30, br: -30
      };
    } else if (t < 2.15) {              // 撞上，晕着退回来
      devX = bsMix(372, 240, bsOut(bsSeg(t, 1.25, 1.9)));
      devO = {
        eye: t < 1.95 ? "dizzy" : "worry", look: [0.5, 0.2], m: "wave",
        tilt: bsMix(-7, 0, bsSeg(t, 1.25, 2.0)), sq: bsSquash(t, 1.25) * 0.7,
        l: [-122, -56, -18], r: [122, -56, 18], bl: -24, br: 24
      };
    } else if (t < 4.12) {              // 退到一边看领导推
      devX = bsMix(240, 190, bsIo(bsSeg(t, 2.15, 2.6)));
      var pushWatch = t > 2.95;
      devO = {
        eye: pushWatch ? "shock" : "worry", look: [0.85, 0], m: pushWatch ? "o" : "wave",
        l: [-112, pushWatch ? -72 : 46, pushWatch ? -14 : 0],
        r: [112, pushWatch ? -72 : 46, pushWatch ? 14 : 0],
        bl: pushWatch ? -26 : 26, br: pushWatch ? 26 : -26
      };
    } else {                            // 墙倒了，高兴跳
      devX = bsMix(190, 168, bsIo(bsSeg(t, 4.12, 4.5)));
      devY += bsHop(t, 4.18, 0.42, 36) + bsHop(t, 4.78, 0.42, 32);
      var wv = Math.sin(t * 13) * 10;
      devO = {
        eye: "joy", m: "open", sq: bsSquash(t, 4.6) * 0.5 + bsSquash(t, 5.2) * 0.5,
        l: [-122, -82 + wv, -16], r: [122, -82 - wv, 16], bl: -26, br: 26
      };
    }
    var dev = ch("dev", devX, devY, 0.64, devO);

    /* 领导小人：前景跑进来推墙 */
    var lead = "", leadGY = GY + 14;
    if (t > 1.78) {
      var inK = bsSeg(t, 1.78, 2.95);
      var leadX = bsMix(-96, 318, bsOut(inK));
      var leadY = leadGY, leadO;
      if (t < 2.95) {
        var st2 = Math.sin(t * 16);
        leadO = {
          eye: "mad", look: [0.9, 0], m: "yell", tilt: 8,
          feet: [[-34 + st2 * 32, -Math.max(0, st2) * 18], [34 - st2 * 32, -Math.max(0, -st2) * 18]],
          l: [-122, 44 - st2 * 36, 0, "fist"], r: [142, -34 + st2 * 20, -10, "point"], bl: 30, br: 16
        };
      } else if (t < 3.5) {             // 双手抵墙往前推
        leadX = bsMix(318, 340, bsIo(bsSeg(t, 2.95, 3.5)));
        leadO = {
          eye: "mad", look: [0.9, 0.1], m: "yell", tilt: bsMix(6, 11, bsSeg(t, 2.95, 3.5)),
          feet: [[-52, 0], [30, 0]],
          l: [128, 38, 0, "fist"], r: [152, -12, 0, "fist"], bl: -8, br: 6, back: "l"
        };
      } else if (t < 4.15) {            // 墙倒，顺势跟一步
        leadX = bsMix(340, 358, bsOut(bsSeg(t, 3.5, 3.8)));
        leadO = {
          eye: "shock", look: [0.8, 0.2], m: "o", tilt: bsMix(11, 4, bsSeg(t, 3.5, 4.15)),
          feet: [[-46, 0], [40, 0]],
          l: [110, 30, 0, "fist"], r: [138, -6, 0, "fist"], bl: -8, br: 6, back: "l"
        };
      } else {                          // 收势，竖大拇指
        leadX = bsMix(358, 352, bsIo(bsSeg(t, 4.15, 4.55)));
        leadY += bsHop(t, 4.35, 0.4, 20);
        leadO = {
          eye: "cool", look: [-0.5, 0], m: "smirk", tilt: 0,
          sq: bsSquash(t, 4.75) * 0.5,
          l: [-118, 66, 0, "fist"], r: [140, -86, 0, "thumb"], bl: 28, br: 24
        };
      }
      lead = ch("lead", leadX, leadY, 0.72, leadO);
    }

    var fx = bsBurst(446, 212, t, 1.25, 74) +
      bsDust(560, GY, t, 3.95, 1.25) + bsDust(452, GY, t, 3.6, 0.8);
    if (t > 4.25) {
      var tw = 0.55 + 0.45 * Math.sin(t * 9);
      fx += bsStar(352, 128, 0.9, YEL, tw) + bsStar(648, 196, 0.7, PINK, 1 - tw * 0.5) +
        bsStar(150, 150, 0.65, SKY, tw * 0.8);
    }
    return h + bricks + crack + plate + dev + lead + fx;
  }

  /* ---------- 03：六个 Dot 举活，Muse 进队 ---------- */
  function bsTeamScene(t) {
    var GY = 340;
    var h = bsBackdrop(150, 150, 118, YEL) + bsBackdrop(586, 150, 108, SKY) + bsGround(GY);
    var jobs = english ? ["API", "UI", "Test", "Docs", "Data", "QA"] : ["接口", "页面", "测试", "文档", "数据", "审查"];
    var cols = [W, YEL, PINK, W, "#bfe9ff", YEL];
    var spots = [                       // 六个一排站队，Muse 进队站队尾
      { x: 66, y: 346, s: 0.36 }, { x: 140, y: 346, s: 0.36 }, { x: 214, y: 346, s: 0.36 },
      { x: 288, y: 346, s: 0.36 }, { x: 362, y: 346, s: 0.36 }, { x: 436, y: 346, s: 0.36 }
    ];
    var museIn = bsSeg(t, 2.1, 3.3);
    var celebrate = t > 3.72;
    var dots = "";
    spots.forEach(function (p, i) {
      var pop = bsBack(bsSeg(t, 0.12 + i * 0.13, 0.62 + i * 0.13));
      if (pop <= 0) return;
      var bob = Math.sin(t * 3.1 + i * 1.4) * 3;
      var jump = celebrate
        ? bsHop(t, 3.82 + i * 0.11, 0.42, 30) + bsHop(t, 4.62 + i * 0.1, 0.42, 26)
        : 0;
      var y = p.y + bob * (celebrate ? 0.4 : 1) + jump;
      var look = museIn > 0.35 ? [0.85, -0.15] : [Math.sin(t * 1.7 + i * 2.1) * 0.6, -0.35];
      var wv = Math.sin(t * 6.5 + i * 1.7) * 6;
      dots += ch("dot", p.x, y, p.s * pop, {
        eye: "ok", look: look,   // joy 的弯线在深色身体上看不见，全程用 ok 的白眼
        m: celebrate || i % 2 ? "open" : "smile",
        tilt: Math.sin(t * 2.6 + i) * 2.5,
        sq: bsSquash(t, 4.24 + i * 0.11) * 0.45 + bsSquash(t, 5.04 + i * 0.1) * 0.45,
        l: [-58, -104 + wv, 0, "fist"], r: [58, -104 - wv, 0, "fist"], bl: -34, br: 34
      });
      /* 手里的活：举在头顶，跟着小人一起动 */
      var cardY = y - 262 * p.s * pop + Math.sin(t * 6.5 + i * 1.7) * 2.5;
      dots += bsCard(p.x, cardY, 74 * pop + 0.001, 48 * pop + 0.001, jobs[i],
        Math.max(1, (english ? 24 : 31) * pop), cols[i], Math.sin(t * 3.4 + i * 1.3) * 4);
    });

    /* Muse 举着“免费版”从右边跳进来 */
    var muse = "";
    if (t > 2.02) {
      var k = bsOut(museIn);
      var mx = bsMix(812, 574, k);
      var my = 348 - Math.abs(Math.sin(museIn * Math.PI * 3)) * 30 * (1 - museIn * 0.55);
      if (celebrate) my += bsHop(t, 3.95, 0.45, 34) + bsHop(t, 4.75, 0.45, 30);
      var signY = my - 212 + Math.sin(t * 7) * 3;
      muse = ch("muse", mx, my, 0.7, {
        eye: "joy", m: "open", air: museIn < 1,
        tilt: bsMix(-16, 0, k) + (celebrate ? Math.sin(t * 6) * 2 : 0),
        sq: bsSquash(t, 3.3) + bsSquash(t, 4.4) * 0.5 + bsSquash(t, 5.2) * 0.5,
        l: [-104, -92, 0, "fist"], r: [104, -92, 0, "fist"], bl: -20, br: 20
      }) + bsCard(mx, signY, 172, 66, english ? "Free" : "免费版", 46, YEL, Math.sin(t * 5.2) * 3.5);
    }

    var fx = bsDust(574, GY + 6, t, 3.3, 1.05);
    if (celebrate) {
      var tw = 0.55 + 0.45 * Math.sin(t * 9);
      fx += bsStar(486, 104, 0.85, YEL, tw) + bsStar(664, 250, 0.65, PINK, 1 - tw * 0.5) +
        bsStar(58, 262, 0.6, SKY, tw * 0.8) + bsStar(300, 66, 0.55, RED, 1 - tw * 0.4);
    }
    return h + dots + muse + fx;
  }

  var SCENES = { wall: bsWallScene, team: bsTeamScene };

  /* ---------- 样式（只作用于 .bs-scene） ---------- */
  var CSS = [
    ".bs-scene{position:relative;box-sizing:border-box;width:100%;max-width:680px;",
    "margin:22px auto;padding:16px 14px 8px;background:#fff0d7;color:#201933;",
    "border:3px solid #201933;border-radius:24px;box-shadow:5px 5px #201933}",
    ".bs-scene .bs-stage svg{display:block;width:100%;height:auto}",
    ".bs-scene figcaption{position:absolute;top:12px;left:12px;z-index:1;",
    "background:#ffcf32;color:#201933;border:3px solid #201933;border-radius:9px;",
    "box-shadow:3px 3px #201933;padding:1px 11px;font-size:13px;font-weight:900;",
    "line-height:1.7;transform:rotate(-2deg)}",
    "@media(prefers-color-scheme:dark){.bs-scene{background:#342e52;color:#fff6e4;",
    "border-color:#fff6e4;box-shadow:5px 5px #120f24}}",
    "@media(max-width:800px){.bs-scene{margin:18px auto;padding:12px 8px 4px;",
    "border-radius:20px}.bs-scene figcaption{top:9px;left:9px;font-size:12px}}"
  ].join("");

  function bsInjectStyle() {
    if (document.getElementById("bs-scene-style")) return;
    var st = document.createElement("style");
    st.id = "bs-scene-style";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  /* ---------- 挂载与播放控制 ---------- */
  function bsMount(el) {
    if (!el || el.bsScene) return el && el.bsScene;
    var name = el.getAttribute("data-bs-scene");
    var draw = SCENES[name];
    var stage = el.querySelector(".bs-stage") || el;
    if (!draw) return null;
    if (typeof ch !== "function" || typeof g !== "function") {
      if (window.console) console.error("[BotSchoolScenes] 没找到 cast.js 的小人，请先加载 cast.js，再加载 scenes.js。");
      return null;
    }
    bsInjectStyle();

    var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    var time = reduced.matches ? BEST[name] : 0;  // 已播到的秒数（只在看得见时走）
    var visible = false, playing = true, raf = 0, lastStamp = 0, lastDraw = 0;

    function render() {
      stage.innerHTML = '<svg viewBox="0 0 720 380" role="presentation" focusable="false">' +
        draw(((time % DURATION) + DURATION) % DURATION) + "</svg>";
    }
    function loop(stamp) {
      raf = 0;
      if (!visible || !playing || reduced.matches || document.hidden) return;
      if (lastStamp) time += Math.min(0.1, (stamp - lastStamp) / 1000);
      lastStamp = stamp;
      if (stamp - lastDraw >= FRAME_MS) { render(); lastDraw = stamp; }
      raf = requestAnimationFrame(loop);
    }
    function kick() {
      lastStamp = 0;
      if (!raf && visible && playing && !reduced.matches && !document.hidden) {
        raf = requestAnimationFrame(loop);
      }
    }
    function onReduced() {
      if (reduced.matches) { time = BEST[name]; render(); }
      else kick();
    }
    if (reduced.addEventListener) reduced.addEventListener("change", onReduced);
    document.addEventListener("visibilitychange", kick);

    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        kick();
      }, { threshold: 0.12 }).observe(el);
    } else {
      visible = true;
    }

    render();
    kick();
    el.bsScene = {
      setTime: function (sec) { time = sec; render(); },
      play: function () { playing = true; kick(); },
      pause: function () { playing = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
    };
    return el.bsScene;
  }

  function bsMountAll(root) {
    var els = (root || document).querySelectorAll("[data-bs-scene]");
    for (var i = 0; i < els.length; i++) bsMount(els[i]);
  }

  window.BotSchoolScenes = { mount: bsMount, mountAll: bsMountAll, DURATION: DURATION };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { bsMountAll(); });
  } else {
    bsMountAll();
  }
})();
