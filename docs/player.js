"use strict";
(() => {
  const { draw, duration } = BotSchoolFilm;
  const film = document.querySelector('#film');
  const stage = film.querySelector('svg');
  const caption = film.querySelector('#film-caption');
  const controls = film.querySelector('.film-controls');
  const toggle = film.querySelector('#film-toggle');
  const progress = film.querySelector('#film-progress');
  const timer = film.querySelector('#film-time');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 800px)');
  const frameMs = 1000 / 30;
  const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  progress.max = duration;

  // 滚走、切标签页和拖动只暂时停表，不改变用户的播放选择。
  let autoplay = !reduced.matches, wantsPlay = false, visible = false, dragging = false;
  let time = 0, painted = -1, lastCue, raf = 0, last = 0, nextFrame = 0;

  function render() {
    if (!visible || document.hidden || painted === time) return;
    const { svg, cue } = draw(time, narrow.matches);
    stage.innerHTML = svg;
    if (cue !== lastCue) {
      // 只保留一份 HTML 字幕；字卡也能由读屏朗读。
      caption.textContent = cue?.text ?? '';
      caption.style.setProperty('--caption', cue?.color ?? '');
      caption.classList.toggle('card', !!cue?.card);
      caption.classList.toggle('heading', !!cue?.heading);
      lastCue = cue;
    }
    progress.value = time;
    if (Math.floor(painted) !== Math.floor(time)) {
      timer.textContent = `${clock(time)} / ${clock(duration)}`;
      progress.setAttribute('aria-valuetext', `第 ${Math.floor(time)} 秒，共 ${Math.floor(duration)} 秒`);
    }
    painted = time;
  }

  function tick(now) {
    raf = 0;
    if (!visible || document.hidden) return;
    if (last) time = Math.min(duration, time + (now - last) / 1000);
    last = now;
    if (time === duration) {
      wantsPlay = false;
      sync();
      return;
    }
    // 按时间排帧；慢帧直接跳到当前画面，不补画积压的帧。
    if (now >= nextFrame - 1) {
      render();
      nextFrame = Math.max(nextFrame + frameMs, now + 1);
    }
    raf = requestAnimationFrame(tick);
  }

  function sync() {
    cancelAnimationFrame(raf);
    last = raf = 0;
    const playing = visible && !document.hidden && wantsPlay;
    const action = playing ? '暂停' : '播放';
    toggle.setAttribute('aria-label', action + '介绍动画');
    toggle.firstElementChild.textContent = playing ? 'Ⅱ' : '▶';
    toggle.lastChild.textContent = action;
    controls.classList.toggle('ended', time === duration);
    render();
    if (playing && !dragging) {
      nextFrame = performance.now() + frameMs;
      raf = requestAnimationFrame(tick);
    }
  }

  function replay() {
    autoplay = false;
    time = 0;
    wantsPlay = true;
    sync();
  }
  toggle.addEventListener('click', () => {
    if (time === duration) return replay();
    autoplay = false;
    wantsPlay = !wantsPlay;
    sync();
  });
  film.querySelector('#film-replay').addEventListener('click', replay);
  progress.addEventListener('input', () => {
    autoplay = false;
    time = progress.valueAsNumber;
    if (time === duration) wantsPlay = false;
    sync();
  });
  progress.addEventListener('keydown', event => {
    const delta = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (!delta) return;
    event.preventDefault();
    progress.value = time + delta;
    progress.dispatchEvent(new Event('input'));
  });
  progress.addEventListener('pointerdown', () => {
    dragging = true;
    sync();
  });
  function release() {
    if (!dragging) return;
    dragging = false;
    sync();
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('blur', release);
  narrow.addEventListener('change', () => {
    // 暂停、片尾或切到后台后转屏，也要用同一时刻的新排版。
    painted = -1;
    render();
  });
  reduced.addEventListener('change', () => {
    if (reduced.matches) autoplay = wantsPlay = false;
    sync();
  });
  document.addEventListener('visibilitychange', sync);
  new IntersectionObserver(entries => {
    const entry = entries.at(-1);
    visible = entry.intersectionRatio > 0;
    // 首屏只露出一条边时先显示首帧，以免读者还没滚到画面就错过开场。
    if (autoplay && (entry.intersectionRatio >= .5 || entry.intersectionRect.height >= innerHeight / 2)) {
      autoplay = false;
      wantsPlay = true;
    }
    sync();
  }, { threshold: [.001, .5] }).observe(stage);
})();
