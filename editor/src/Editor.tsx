import { useCallback, useEffect, useRef, useState } from 'react';
import { askSlide, loadDeck, loadHistory, loadTheme, saveDeck, setTheme, type Past, type Pick } from './api.ts';
import { AskBox, type Job } from './AskBox.tsx';
import { Compare } from './Compare.tsx';
import { hideName, mmss, newSlide, scriptAt, setScript, totalSeconds, type AskResult, type Deck, type Slide, type Theme } from './deck.ts';
import { Export } from './Export.tsx';
import type { Studio } from './main.tsx';
import { Screens } from './Screens.tsx';
import { Settings } from './Settings.tsx';
import { SlideForm } from './SlideForm.tsx';

/** 고친 뒤 0.5초 쉬면 저장한다. 저장은 한 번에 하나씩, 늘 마지막 내용으로 한다. */
function useAutosave(name: string) {
  const [status, setStatus] = useState<'saved' | 'saving' | string>('saved');
  const pending = useRef<Deck>(null);
  const busy = useRef<Promise<void>>(null);
  const timer = useRef(0);

  const flush = useCallback((): Promise<void> => {
    clearTimeout(timer.current);
    if (busy.current) return busy.current;
    if (!pending.current) return Promise.resolve();
    const work = async () => {
      let error = '';
      while (pending.current && !error) {
        const deck: Deck = pending.current;
        pending.current = null;
        await saveDeck(name, deck).catch((e) => { pending.current ??= deck; error = e.message; });
      }
      busy.current = null;
      setStatus(error || 'saved');
    };
    return (busy.current = work());
  }, [name]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (pending.current || busy.current) { flush(); e.preventDefault(); } };
    addEventListener('beforeunload', warn);
    return () => { removeEventListener('beforeunload', warn); flush(); };
  }, [flush]);

  const save = (deck: Deck) => {
    pending.current = deck;
    setStatus('saving');
    clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 500);
  };
  return { status, save, flush };
}

export function Editor({ name, studio, screens }: { name: string; studio: Studio; screens: boolean }) {
  const [deck, setDeck] = useState<Deck>();
  const [error, setError] = useState('');
  useEffect(() => { loadDeck(name).then(setDeck, (e) => setError(e.message)); }, [name]);

  if (error) return <main className="home"><p className="error" role="alert">{error}</p><a href="#">처음 화면으로</a></main>;
  return deck ? <Desk name={name} first={deck} studio={studio} screens={screens} /> : null;
}

function Desk({ name, first, studio, screens }: { name: string; first: Deck; studio: Studio; screens: boolean }) {
  const [deck, setDeck] = useState(first);
  const [pos, setPos] = useState({ si: 0, step: 0 });
  const [ready, setReady] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [theme, setThemeState] = useState<Theme>();
  const [panel, setPanel] = useState<'settings' | 'past' | 'deleted' | 'screens' | 'export' | undefined>(screens ? 'screens' : undefined);
  const [history, setHistory] = useState<Record<string, Past[]>>({});
  const [past, setPast] = useState<Past>(); // 미리보기에 띄운 지난 모습
  const [notice, setNotice] = useState('');
  const [pick, setPick] = useState<Pick>(); // 미리보기에서 짚은 요소
  const [asks, setAsks] = useState<Record<string, string>>({}); // 장마다 적던 요청
  const [askError, setAskError] = useState<{ id: string; text: string }>();
  const [job, setJob] = useState<Job>();
  const [answer, setAnswer] = useState<{ base: Slide; result: AskResult; open: boolean }>();
  const working = useRef<Job>(null);
  const { status, save, flush } = useAutosave(name);
  const latest = useRef(deck);
  const frame = useRef<HTMLIFrameElement>(null);
  const channel = useRef<BroadcastChannel>(null);
  const play = `/play/${encodeURIComponent(name)}/`;

  const si = Math.min(pos.si, deck.slides.length - 1);
  const slide = deck.slides[si];
  const step = Math.min(pos.step, slide.steps - 1);

  const select = (nsi: number, nstep = 0) => { setPos({ si: nsi, step: nstep }); setDeleting(false); setPanel(undefined); setPast(undefined); };
  const shown = useRef(slide.id); // 답이 왔을 때 보고 있는 장
  shown.current = slide.id;
  const update = (next: Deck) => {
    latest.current = next;
    setDeck(next);
    save(next);
    channel.current?.postMessage({ deck: next }); // 열려 있는 발표 화면과 발표자 창
  };
  const change = (slides: Slide[]) => update({ ...latest.current, slides });
  const changeSlide = (f: (s: Slide) => Slide) => change(latest.current.slides.map((x) => (x.id === slide.id ? f(x) : x)));

  useEffect(() => { loadTheme(name).then(setThemeState, () => {}); }, [name]);
  const pickTheme = (id: string) => setTheme(name, id).then((t) => {
    setThemeState(t);
    channel.current?.postMessage({ theme: t });
  }, (e) => setNotice(e.message));

  /** 지금까지 고친 것을 저장본으로 남기고 지난 모습을 읽는다. */
  const readHistory = async () => {
    await flush();
    const h = await loadHistory(name);
    setHistory(h);
    return h;
  };
  const openPanel = (p: 'past' | 'deleted') => {
    setNotice('');
    setPast(undefined);
    readHistory().then(() => setPanel(p), (e) => setNotice(e.message));
  };
  const pasts = (history[slide.id] ?? []).filter((p) => JSON.stringify(p.slide) !== JSON.stringify(slide));
  const deleted = Object.entries(history).filter(([id]) => !deck.slides.some((s) => s.id === id)).map(([, list]) => list[0]);

  useEffect(() => {
    const ch = new BroadcastChannel(`hss:/play/${name}/`);
    channel.current = ch;
    return () => ch.close();
  }, [name]);

  useEffect(() => {
    const f = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow) return;
      if (e.data.hss === 'ready') setReady(true);
      if (e.data.hss === 'pos') select(e.data.si, e.data.step);
      if (e.data.hss === 'pick') setPick(e.data.pick ?? undefined);
    };
    addEventListener('message', f);
    return () => removeEventListener('message', f);
  }, []);

  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage(past
      ? { hss: 'deck', theme, deck: { ...deck, slides: deck.slides.map((s) => (s.id === past.slide.id ? past.slide : s)) }, si, step: past.slide.steps - 1 }
      : { hss: 'deck', theme, deck, si, step }, location.origin);
  }, [ready, deck, theme, past, si, step]);

  const addSlide = () => {
    const slides = [...deck.slides];
    slides.splice(si + 1, 0, newSlide('list', '새 장'));
    change(slides);
    select(si + 1);
  };
  const move = (d: -1 | 1) => {
    const slides = [...deck.slides];
    [slides[si], slides[si + d]] = [slides[si + d], slides[si]];
    change(slides);
    select(si + d, step);
  };
  const remove = () => {
    // 지우기 직전 모습이 저장본에 남은 것을 확인하고 지운다
    readHistory().then(() => {
      change(latest.current.slides.filter((s) => s.id !== slide.id));
      select(Math.max(0, si - 1));
    }, (e) => setNotice(e.message));
  };
  const revive = (s: Slide) => {
    const slides = [...deck.slides];
    slides.splice(si + 1, 0, s);
    change(slides);
    select(si + 1);
  };

  useEffect(() => () => working.current?.stop.abort(), []);
  const ask = () => {
    const base = slide, j: Job = { id: base.id, no: si + 1, at: Date.now(), stop: new AbortController() };
    working.current = j;
    setJob(j);
    setAnswer(undefined);
    setAskError(undefined);
    askSlide(name, { slide: base, no: si + 1, step, pick: pick ?? null, text: asks[base.id] }, j.stop.signal)
      .then((result) => setAnswer({ base, result, open: shown.current === base.id }),
        (e) => { if (!j.stop.signal.aborted) setAskError({ id: base.id, text: e.message }); })
      .finally(() => { working.current = null; setJob(undefined); });
  };
  const answerNo = answer ? deck.slides.findIndex((s) => s.id === answer.base.id) : -1;
  const accept = () => {
    const { base, result } = answer!;
    setAnswer(undefined);
    // 바꾸기 전 모습을 먼저 남기고, 바꾼 뒤에도 바로 남긴다
    readHistory().then(() => {
      change(latest.current.slides.map((s) => (s.id === base.id ? result.slide : s)));
      setAsks((a) => ({ ...a, [base.id]: '' }));
      return readHistory();
    }).catch((e) => setNotice(e.message));
  };

  // 시작 화면에서 넘어왔을 때만 저절로 연다. 새로고침하면 다시 열리지 않게 주소를 되돌린다
  useEffect(() => { if (screens) window.history.replaceState(null, '', `#${encodeURIComponent(name)}`); }, [screens, name]);
  const applyScreens = (made: Slide[]) => {
    setPanel(undefined);
    readHistory().then(() => {
      change(latest.current.slides.map((s) => made.find((m) => m.id === s.id) ?? s));
      return readHistory();
    }).catch((e) => setNotice(e.message));
  };

  /** 장 안의 글을 통째로 바꾼다. 사진 경로는 따옴표 앞까지 맞아야 바꾼다. */
  const replaceIn = (s: Slide, from: RegExp | string, to: string): Slide => JSON.parse(JSON.stringify(s).replaceAll(from, to));
  const swapPhoto = (from: string, to: string) => {
    const re = new RegExp(`${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=["\\\\])`, 'g');
    change(latest.current.slides.map((s) => replaceIn(s, re, to)));
  };
  const hideIn = (no: number, who: string) => change(latest.current.slides.map((s, i) => (i === no - 1 ? replaceIn(s, who, hideName(who)) : s)));

  return (
    <div className="desk">
      <header className="top">
        <a href="#">내 발표</a>
        <h1>{name}</h1>
        <span className={`top-status${status === 'saved' || status === 'saving' ? '' : ' error'}`} role="status">
          {status === 'saved' ? '저장했습니다' : status === 'saving' ? '저장하는 중' : <>{status} <button onClick={flush}>다시 저장</button></>}
        </span>
        <button onClick={studio.openAi}>AI와 발표 규칙</button>
        <button onClick={() => setPanel('settings')}>테마와 움직임</button>
        <button onClick={() => setPanel('export')}>내보내기</button>
        <button className="primary" onClick={() => window.open(`${play}#${si + 1}.${step}`, 'hss-play')}>발표 열기</button>
      </header>

      <nav className="rail" aria-label="장 목록">
        <ol>
          {deck.slides.map((s, i) => (
            <li key={s.id}>
              <button aria-current={i === si} onClick={() => select(i)}>
                <span className="rail-no">{i + 1}</span><span className="rail-title">{s.title || '제목 없음'}</span><small>{mmss(s.seconds)}</small>
              </button>
            </li>
          ))}
        </ol>
        <div className="rail-foot">
          <p>전체 {deck.slides.length}장 <b>{mmss(totalSeconds(deck))}</b></p>
          <button onClick={addSlide}>아래에 장 추가</button>
          <button disabled={!!job} onClick={() => (studio.settings?.ai ? setPanel('screens') : studio.openAi())}>대본에 맞는 화면 만들기</button>
          <div className="row">
            <button disabled={si === 0} onClick={() => move(-1)}>위로</button>
            <button disabled={si === deck.slides.length - 1} onClick={() => move(1)}>아래로</button>
            <button disabled={deck.slides.length === 1} onClick={() => setDeleting(true)}>삭제</button>
          </div>
          <button onClick={() => (panel === 'deleted' ? setPanel(undefined) : openPanel('deleted'))}>지운 장</button>
          {panel === 'deleted' && (
            <div className="past">
              {deleted.length ? <p className="soft">고르면 지금 장 아래에 되살립니다.</p> : <p className="soft">지운 장이 없습니다.</p>}
              {deleted.map((p) => <button key={p.slide.id} onClick={() => revive(p.slide)}>{p.slide.title || '제목 없음'}</button>)}
            </div>
          )}
          {deleting && (
            <div className="confirm" role="alertdialog" aria-label="장 삭제 확인">
              <p>{si + 1}장과 대본을 지울까요? ‘지운 장’에서 되살릴 수 있습니다.</p>
              <div className="row"><button className="danger" onClick={remove}>지우기</button><button onClick={() => setDeleting(false)}>그대로 두기</button></div>
            </div>
          )}
        </div>
      </nav>

      <main className="center">
        <iframe ref={frame} title="미리보기" src={`${play}?view=edit`} />
        <div className="steps">
          <b>{si + 1}장 · {step + 1}단계</b>
          <div role="group" aria-label="단계">
            {Array.from({ length: slide.steps }, (_, k) => (
              <button key={k} aria-label={`${k + 1}단계`} aria-current={k === step} onClick={() => select(si, k)}>{k + 1}</button>
            ))}
          </div>
          <label className="steps-motion"><input type="checkbox" checked={slide.motion === 'off'}
            onChange={(e) => { const motion = e.target.checked ? 'off' : 'on'; changeSlide((s) => ({ ...s, motion })); }} />이 장 움직임 끄기</label>
          <button onClick={() => (panel === 'past' ? select(si, step) : openPanel('past'))}>지난 모습</button>
        </div>
        {answer && !answer.open && answerNo >= 0 && (
          <div className="row answer" role="status"><span>{answerNo + 1}장에 요청한 결과가 나왔습니다.</span>
            <button onClick={() => { select(answerNo); setAnswer({ ...answer, open: true }); }}>전·후 보기</button></div>
        )}
        {notice && <p className="error" role="alert">{notice}</p>}
        {panel === 'past' && (
          <div className="past past-slide">
            <p className="soft">{pasts.length ? '고르면 위 미리보기에 그때 모습이 보입니다. 대본도 함께 되돌아갑니다.' : '이 장에는 아직 다른 지난 모습이 없습니다.'}</p>
            <div className="past-list">
              {pasts.map((p) => (
                <button key={p.at} aria-pressed={p === past} onClick={() => setPast(p)}>
                  {new Date(p.at).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' })}
                </button>
              ))}
            </div>
            <div className="row">
              <button className="primary" disabled={!past} onClick={() => { changeSlide(() => past!.slide); select(si); }}>이 모습으로 되돌리기</button>
              <button onClick={() => select(si, step)}>그만두기</button>
            </div>
          </div>
        )}
        <SlideForm key={slide.id} name={name} studio={studio} slide={slide} onChange={changeSlide} onStep={(k) => select(si, k)} />
      </main>

      <aside className="script">
        <label htmlFor="script">{step + 1}단계 대본</label>
        <textarea id="script" value={scriptAt(slide, step)} onChange={(e) => { const text = e.target.value; changeSlide((s) => setScript(s, step, text)); }}
          placeholder="이 단계에서 할 말을 적으세요." />
        <div className="seconds">
          <span>이 장 어림 시간</span>
          <label><input type="number" min={0} max={99} value={Math.floor(slide.seconds / 60)}
            onChange={(e) => changeSlide(() => ({ ...slide, seconds: Math.max(0, +e.target.value) * 60 + (slide.seconds % 60) }))} />분</label>
          <label><input type="number" min={0} max={59} step={5} value={slide.seconds % 60}
            onChange={(e) => changeSlide(() => ({ ...slide, seconds: Math.floor(slide.seconds / 60) * 60 + Math.min(59, Math.max(0, +e.target.value)) }))} />초</label>
        </div>
        <AskBox ai={studio.settings?.ai} no={si + 1} step={step} pick={past ? undefined : pick} text={asks[slide.id] ?? ''} job={job}
          error={askError?.id === slide.id ? askError.text : ''} onText={(t) => setAsks({ ...asks, [slide.id]: t })}
          onUnpick={() => frame.current?.contentWindow?.postMessage({ hss: 'unpick' }, location.origin)} onAsk={ask} onAi={studio.openAi} />
        <p className="soft">발표 화면에서 S는 대본 보기, P는 발표자 창, F는 전체 화면입니다.</p>
      </aside>
      {answer?.open && answerNo >= 0 && <Compare name={name} deck={deck} theme={theme} no={answerNo + 1} before={deck.slides[answerNo]} result={answer.result}
        edited={JSON.stringify(deck.slides[answerNo]) !== JSON.stringify(answer.base)} onAccept={accept} onReject={() => setAnswer(undefined)} />}
      {panel === 'screens' && <Screens name={name} deck={deck} theme={theme} onApply={applyScreens} onClose={() => setPanel(undefined)} />}
      {panel === 'export' && <Export name={name} studio={studio} ready={flush} onPhoto={swapPhoto} onHide={hideIn}
        onGo={(no) => select(no - 1)} onClose={() => setPanel((p) => (p === 'export' ? undefined : p))} />}
      {panel === 'settings' && <Settings theme={theme?.id} level={deck.motion.level} onTheme={pickTheme} onClose={() => setPanel(undefined)}
        onLevel={(level) => update({ ...latest.current, motion: { level } })} />}
    </div>
  );
}
