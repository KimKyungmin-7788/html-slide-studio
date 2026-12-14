/* 발표 화면. 주소: #장.단계 (장은 1부터, 단계는 0부터)
   ?view=presenter 발표자 창 / ?view=edit 편집 화면 안 미리보기(다른 창과 위치를 맞추지 않는다) / ?view=print 대본 인쇄본
   내보낸 폴더에서는 deck.js가 HSS_DATA에 발표와 테마를 담아 두므로 파일을 따로 읽지 않는다. */
(() => {
  const VIEW = new URLSearchParams(location.search).get('view');
  const BASE = location.pathname;
  const ch = new BroadcastChannel('hss:' + decodeURIComponent(BASE));
  let deck, theme, si = 0, step = 0, draw = () => {};

  const add = (parent, cls, tag = 'div') => { const e = document.createElement(tag); e.className = cls; parent.append(e); return e; };
  const clamp = (n, max) => Math.max(0, Math.min(Number.isFinite(n) ? n : 0, max));
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  // {{민}}처럼 적은 글자는 화면에서 흐리게 가린다(이름 가운데 글자 가리기). 대본에서는 괄호만 뺀다
  const HIDDEN = /\{\{([^{}<>"\\]{1,4})\}\}/g;
  const lineAt = (s, k) => (s.script.find((r) => r.step === k)?.text ?? '').replace(HIDDEN, '$1');

  /* 숫자 올라가기('보통'에서만). 앞뒤 글자와 소수 자릿수, 쉼표를 지키고 끝에는 적은 글자 그대로 둔다. */
  function countUp(e) {
    const text = e.dataset.count, m = text.match(/[\d,]*\.?\d+/);
    if (!m) return;
    const to = +m[0].replaceAll(',', ''), digits = m[0].split('.')[1]?.length ?? 0, t0 = performance.now();
    const opts = { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: m[0].includes(',') };
    const tick = (t) => {
      const k = Math.min(1, Math.max(0, (t - t0) / 700));
      e.textContent = k < 1 ? text.replace(m[0], (to * (1 - (1 - k) ** 3)).toLocaleString('ko-KR', opts)) : text;
      if (k < 1) requestAnimationFrame(tick);
    };
    tick(t0);
  }

  /* 한 칸에 슬라이드 한 장을 그린다. 같은 장이면 단계만 바꿔 다시 그리지 않는다. */
  function makeView(box) {
    const stage = add(box, 'stage');
    let el, drawn;
    const fit = () => {
      if (!el) return;
      const k = Math.min(stage.clientWidth / 1280, stage.clientHeight / 720);
      el.style.transform = `scale(${k}) translate(-50%,-50%)`;
    };
    new ResizeObserver(fit).observe(stage);
    return (slide, at) => {
      if (!slide) { stage.replaceChildren(); drawn = null; return; }
      const html = (slide.kind === 'free' ? slide.html : HSS_BLOCKS[slide.block.type].html(slide.title, slide.block.data)).replace(HIDDEN, '<span class="hide">$1</span>');
      let fresh = false;
      if (drawn !== slide.id + html) {
        stage.replaceChildren();
        el = add(stage, 'slide', 'section');
        el.innerHTML = html;
        drawn = slide.id + html;
        fresh = true;
      }
      const motion = slide.motion === 'off' ? 'none' : deck.motion.level;
      el.dataset.motion = motion;
      el.querySelectorAll('[data-from],[data-on],[data-at]').forEach((e) => {
        const { from, on, at: only } = e.dataset, start = +(from ?? on);
        const vis = only ? only.split(',').map(Number).includes(at) : at >= start;
        if (vis && !fresh && motion === 'normal' && !e.classList.contains('vis')) e.querySelectorAll('[data-count]').forEach(countUp);
        e.classList.toggle('vis', vis);
        e.classList.toggle('now', !only && at === start);
      });
      // 크기 맞추기는 단계를 켠 뒤에 한다. 그래야 새로 그린 장은 지금 단계까지 바로 보이고, 다음 단계부터 서서히 나타난다
      if (fresh) fit();
    };
  }

  function applyDeck(d, t) {
    deck = d; theme = t;
    document.title = VIEW === 'presenter' ? `발표자 창 - ${deck.title}` : deck.title;
    for (const [k, v] of Object.entries(theme.vars)) document.documentElement.style.setProperty(k, v);
  }

  function go(nsi, nstep, from) {
    si = clamp(nsi, deck.slides.length - 1);
    step = clamp(nstep, (deck.slides[si]?.steps ?? 1) - 1);
    history.replaceState(null, '', `${location.search}#${si + 1}.${step}`);
    draw();
    if (from === 'channel') return; // 다른 창이 시킨 이동은 되돌려 알리지 않는다
    if (VIEW === 'edit') parent.postMessage({ hss: 'pos', si, step }, location.origin);
    else ch.postMessage({ pos: { si, step } });
  }
  const next = () => {
    if (step < deck.slides[si].steps - 1) go(si, step + 1);
    else if (si < deck.slides.length - 1) go(si + 1, 0);
  };
  const prev = () => {
    if (step > 0) go(si, step - 1);
    else if (si > 0) go(si - 1, deck.slides[si - 1].steps - 1);
  };
  const fromHash = () => { const [a, b] = location.hash.slice(1).split('.').map(Number); return [(a || 1) - 1, b || 0]; };

  function audience() {
    const view = makeView(document.body);
    const script = add(document.body, 'p-script');
    script.hidden = true;
    draw = () => {
      const s = deck.slides[si];
      view(s, step);
      script.replaceChildren();
      add(script, '', 'b').textContent = `${si + 1}장 · ${step + 1}단계`;
      script.append(lineAt(s, step) || '이 단계에 적은 대본이 없습니다.');
    };
    if (VIEW === 'edit') picking(); else addEventListener('click', next);
    return { s: () => { script.hidden = !script.hidden; } };
  }

  /* 편집 화면 안에서는 누른 요소를 AI 요청 대상으로 짚는다. 다시 누르거나 빈 곳을 누르면 풀린다. */
  function picking() {
    document.body.classList.add('p-edit');
    let picked, at;
    const tell = (pick) => parent.postMessage({ hss: 'pick', pick }, location.origin);
    const set = (e) => {
      picked?.classList.remove('p-picked');
      picked = e;
      if (!e) return tell(null);
      const text = e.innerText?.replace(/\s+/g, ' ').trim() ?? '';
      const copy = e.cloneNode(true);
      for (const x of [copy, ...copy.querySelectorAll('*')]) x.classList.remove('vis', 'now');
      tell(e.dataset.pick ? { label: e.dataset.pick, html: text } : { label: text ? `“${text.slice(0, 16)}${text.length > 16 ? '…' : ''}”` : '그림', html: copy.outerHTML.slice(0, 1500) });
      e.classList.add('p-picked');
    };
    addEventListener('click', ({ target: t }) => {
      const free = deck.slides[si].kind === 'free' && !t.matches('.slide,.stage,body,html') ? t.closest('svg') ?? t : null;
      const e = t.closest('[data-pick]') ?? free;
      set(e === picked ? null : e);
    });
    addEventListener('message', (e) => { if (e.origin === location.origin && e.data.hss === 'unpick') set(null); });
    const before = draw;
    draw = () => {
      before();
      if (picked && (!picked.isConnected || at !== `${si}.${step}`)) set(null);
      at = `${si}.${step}`;
    };
  }

  function presenter() {
    const v = add(document.body, 'v');
    v.innerHTML = `<div class="v-main"><div class="v-head"></div><div class="v-script"></div></div>
      <div class="v-side"><div class="v-time"><h3>남은 시간</h3><div class="v-left"></div>
      <dl><dt>지난 시간</dt><dd data-k="past"></dd><dt>남은 분량</dt><dd data-k="rest"></dd><dt>진행</dt><dd data-k="gap"></dd></dl>
      <div class="v-btns"><button data-b="play"></button><button data-b="reset">처음부터</button></div></div>
      <div><h3>지금 화면</h3><div class="v-view"></div></div><div><h3 data-k="next"></h3><div class="v-view"></div></div></div>`;
    const $ = (q) => v.querySelector(q);
    const [now, after] = [...v.querySelectorAll('.v-view')].map(makeView);
    let t0 = null, kept = 0; // t0: 시계가 도는 동안의 시작 시각, kept: 멈추기 전까지 흐른 초
    const past = () => kept + (t0 === null ? 0 : (Date.now() - t0) / 1000);
    const play = (on) => { if (on === (t0 !== null)) return; if (on) t0 = Date.now(); else { kept = past(); t0 = null; } tick(); };
    const tick = () => {
      const total = deck.slides.reduce((a, s) => a + s.seconds, 0);
      const s = deck.slides[si];
      const rest = deck.slides.slice(si + 1).reduce((a, x) => a + x.seconds, 0) + s.seconds * (1 - step / s.steps);
      const left = total - past(), gap = Math.round(left - rest);
      $('.v-left').textContent = (left < 0 ? '+' : '') + mmss(Math.abs(left));
      $('[data-k=past]').textContent = `${mmss(past())} / ${mmss(total)}`;
      $('[data-k=rest]').textContent = mmss(rest);
      const g = $('[data-k=gap]');
      g.textContent = Math.abs(gap) < 5 ? '계획대로' : gap > 0 ? `${mmss(gap)} 빠름` : `${mmss(-gap)} 늦음`;
      g.className = gap <= -5 ? 'late' : '';
      $('[data-b=play]').textContent = t0 !== null ? '시계 멈춤' : '시계 시작';
    };
    setInterval(() => deck && tick(), 500);
    $('[data-b=play]').onclick = (e) => { play(t0 === null); e.target.blur(); };
    $('[data-b=reset]').onclick = (e) => { t0 = null; kept = 0; go(0, 0); e.target.blur(); };
    let last;
    draw = () => {
      const s = deck.slides[si], at = `${si}.${step}`;
      // 첫 장면에서 앞으로 넘기는 순간 시계를 시작한다
      if (last === '0.0' && at !== last && t0 === null && kept === 0) play(true);
      last = at;
      const head = $('.v-head');
      head.replaceChildren();
      add(head, '', 'b').textContent = `${si + 1}장 · ${step + 1}단계`;
      head.append(`${s.title} (전체 ${deck.slides.length}장, 이 장 ${s.steps}단계)`);
      const box = $('.v-script');
      box.replaceChildren();
      for (let k = 0; k < s.steps; k++) {
        const row = add(box, k === step ? 'cur' : '');
        add(row, '', 'small').textContent = `${k + 1}단계`;
        row.append(lineAt(s, k) || '(대본 없음)');
      }
      const cur = box.querySelector('.cur');
      box.scrollTop = cur.offsetTop - box.offsetTop - 24;
      now(s, step);
      const n = deck.slides[si + 1];
      $('[data-k=next]').textContent = n ? `다음 장: ${n.title}` : '마지막 장입니다';
      after(n, n ? n.steps - 1 : 0);
      tick();
    };
    return {};
  }

  /* 장마다 마지막 단계 화면과 단계별 대본을 늘어놓고 인쇄 창을 연다. */
  function printView() {
    deck = { ...deck, motion: { level: 'none' } };
    document.body.classList.add('p-print');
    add(document.body, 'pr-title', 'h1').textContent = `${deck.title} 대본`;
    deck.slides.forEach((s, i) => {
      const page = add(document.body, 'pr-slide');
      add(page, 'pr-head', 'h2').textContent = `${i + 1}장. ${s.title} (${mmss(s.seconds)})`;
      makeView(add(page, 'pr-view'))(s, s.steps - 1);
      const box = add(page, 'pr-script');
      for (let k = 0; k < s.steps; k++) {
        const row = add(box, '', 'p');
        add(row, '', 'small').textContent = `${k + 1}단계`;
        row.append(lineAt(s, k) || '(대본 없음)');
      }
    });
    const imgs = [...document.images].map((im) => im.decode().catch(() => {}));
    Promise.all([document.fonts.ready, ...imgs]).then(() => setTimeout(print, 300));
  }

  async function load() {
    if (globalThis.HSS_DATA) return applyDeck(HSS_DATA.deck, HSS_DATA.theme);
    const get = async (u) => { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error(u); return r.json(); };
    const d = await get(BASE + 'deck.json');
    applyDeck(d, await get(BASE + d.theme));
  }

  load().then(() => {
    if (VIEW === 'print') return printView();
    const keys = VIEW === 'presenter' ? presenter() : audience();
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const act = {
        ArrowRight: next, ArrowDown: next, PageDown: next, ' ': next, Enter: next,
        ArrowLeft: prev, ArrowUp: prev, PageUp: prev,
        Home: () => go(0, 0), End: () => go(deck.slides.length - 1, 0),
      }[e.key] ?? {
        KeyS: keys.s,
        KeyP: VIEW ? undefined : () => open(`${BASE}?view=presenter#${si + 1}.${step}`, 'hss-presenter', 'width=1200,height=760'),
        KeyF: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()),
      }[e.code]; // 한글 입력 상태에서도 되도록 글쇠 위치로 본다
      if (act) { e.preventDefault(); act(); }
    });
    addEventListener('hashchange', () => go(...fromHash()));
    const onDeck = (m) => { applyDeck(m.deck ?? deck, m.theme ?? theme); go(m.si ?? si, m.step ?? step, 'channel'); };
    if (VIEW === 'edit') {
      addEventListener('message', (e) => { if (e.origin === location.origin && e.data.hss === 'deck') onDeck(e.data); });
    } else {
      ch.onmessage = ({ data }) => {
        if (data.deck || data.theme) onDeck(data);
        else if (data.pos && (data.pos.si !== si || data.pos.step !== step)) go(data.pos.si, data.pos.step, 'channel');
      };
    }
    go(...fromHash(), 'channel');
    if (VIEW === 'edit') parent.postMessage({ hss: 'ready' }, location.origin);
  }).catch(() => { add(document.body, 'p-msg').textContent = '발표를 열 수 없습니다. 발표 폴더에 deck.json과 테마 파일이 있는지 확인해 주세요.'; });
})();
