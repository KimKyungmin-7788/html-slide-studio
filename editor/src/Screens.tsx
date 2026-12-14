import { useEffect, useRef, useState } from 'react';
import { askSlide } from './api.ts';
import { letters, type AskResult, type Deck, type Slide, type Theme } from './deck.ts';
import { Preview } from './Preview.tsx';

const request = (deck: Deck, s: Slide) => `이 장의 대본을 읽고 알맞은 화면을 만들어 줘.
- 대본은 ${s.script.length}단계다. 화면도 정확히 ${s.steps}단계가 되게 하고, 각 단계에서 말하는 내용이 그 단계에 나타나게 한다.
${s.steps > 1 ? `- 목록, 세 칸 흐름, 숫자 카드, 설문 카드는 첫 단계에 제목만 보이고 항목이 두 번째 단계부터 하나씩 나온다. 그러니 항목은 정확히 ${s.steps - 1}개다. 첫 단계에서 말하는 내용은 항목으로 넣지 않는다.` : '- 한 단계짜리 장이다. 표지, 구간 표지, 큰 문장(덧붙이는 말 없이) 가운데 하나를 쓴다.'}
- 지금 목록이나 큰 문장은 임시 화면이다. 블록 가운데 내용에 가장 맞는 것을 고른다. 숫자가 핵심이면 숫자 카드, 순서나 세 갈래면 세 칸 흐름, 나열이면 단계별 목록을 쓴다.
- 이 장에 사진이 없으면 사진 블록을 쓰지 않는다.
- 블록으로 단계 수를 맞출 수 없거나 사진에 여러 단계가 필요할 때만 자유 칸으로 짠다.
- 화면 글은 대본에 있는 말로 짧게 쓴다. 제목과 시간은 그대로 두고 대본은 고치지 않는다.
발표 전체 차례: ${deck.slides.map((x, i) => `${i + 1}. ${x.title}`).join(' / ')}`;

type Props = { name: string; deck: Deck; theme?: Theme; onApply: (slides: Slide[]) => void; onClose: () => void };
type Result = AskResult | { error: string };

/** 고른 장마다 대본에 맞는 화면을 AI가 만든다. 전·후를 보고 고른 장만 바꾼다. */
export function Screens({ name, deck, theme, onApply, onClose }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const [on, setOn] = useState(() => new Set(deck.slides.filter((s) => s.script.length).map((s) => s.id)));
  const [results, setResults] = useState<Record<string, Result>>({});
  const [phase, setPhase] = useState<'pick' | 'work' | 'done'>('pick');
  const stop = useRef<AbortController>(null);
  useEffect(() => { box.current?.showModal(); return () => stop.current?.abort(); }, []);

  const toggle = (id: string) => { const n = new Set(on); if (!n.delete(id)) n.add(id); setOn(n); };
  const run = async () => {
    const c = new AbortController(), queue = deck.slides.filter((s) => on.has(s.id)), failed: string[] = [];
    stop.current = c;
    setResults({});
    setPhase('work');
    const worker = async () => {
      for (let s = queue.shift(); s && !c.signal.aborted; s = queue.shift()) {
        const slide = s;
        const r: Result = await askSlide(name, { slide, no: deck.slides.indexOf(slide) + 1, step: 0, pick: null, text: request(deck, slide) }, c.signal)
          .then((x) => (letters(x.slide) === letters(slide) ? x : { error: 'AI가 대본 글자를 바꿔서 쓰지 않았습니다.' }), (e) => ({ error: e.message }));
        if (c.signal.aborted) return;
        if ('error' in r) failed.push(slide.id);
        setResults((all) => ({ ...all, [slide.id]: r }));
      }
    };
    await Promise.all([worker(), worker(), worker()]); // 세 장씩 함께 만든다
    setOn((now) => new Set([...now].filter((id) => !failed.includes(id))));
    if (box.current) setPhase('done');
  };
  const good = (id: string) => { const r = results[id]; return r && 'slide' in r ? r : undefined; };
  const asked = Object.keys(results).length, chosen = deck.slides.filter((s) => on.has(s.id) && good(s.id));

  return (
    <dialog ref={box} className="settings screens" aria-label="대본에 맞는 화면 만들기" onCancel={(e) => { e.preventDefault(); if (phase === 'pick') onClose(); }}>
      <h2>대본에 맞는 화면 만들기</h2>
      {phase !== 'done' ? (
        <>
          <p className="soft">고른 장의 대본을 AI가 읽고 알맞은 화면을 만듭니다. 대본은 바뀌지 않고, 결과를 보고 고른 장만 반영합니다.</p>
          <ul className="screens-pick">
            {deck.slides.map((s, i) => {
              const r = results[s.id];
              return <li key={s.id}><label className="check"><input type="checkbox" disabled={phase === 'work' || !s.script.length} checked={on.has(s.id)} onChange={() => toggle(s.id)} />
                <span>{i + 1}. {s.title || '제목 없음'}</span>
                <small>{!s.script.length ? '대본 없음' : phase === 'pick' || !on.has(s.id) ? '' : !r ? '기다리는 중' : 'error' in r ? '만들지 못함' : '만들었음'}</small></label></li>;
            })}
          </ul>
          <div className="row">
            {phase === 'pick' ? <><button className="primary" disabled={!on.size} onClick={run}>{on.size}장 화면 만들기</button><button onClick={onClose}>나중에 하기</button></>
              : <><span role="status">{on.size}장 가운데 {asked}장 끝남</span><button onClick={() => { stop.current?.abort(); setPhase('pick'); }}>그만두기</button></>}
          </div>
        </>
      ) : (
        <>
          <p className="soft">반영할 장만 켜 두세요. 반영한 뒤에도 ‘지난 모습’에서 되돌릴 수 있습니다.</p>
          <ul className="screens-list">
            {deck.slides.map((s, i) => {
              const r = results[s.id], ok = good(s.id);
              return r && (
                <li key={s.id}>
                  <label className="check"><input type="checkbox" disabled={!ok} checked={on.has(s.id)} onChange={() => toggle(s.id)} /><b>{i + 1}. {s.title || '제목 없음'}</b></label>
                  {'error' in r ? <p className="error">{r.error}</p> : (
                    <>
                      {r.slide.steps !== s.steps && <p className="error">단계가 {s.steps}개에서 {r.slide.steps}개로 바뀝니다. {r.slide.steps < s.steps && '넘친 대본은 마지막 단계에 붙습니다.'}</p>}
                      <div className="compare-views">
                        <div><small>바꾸기 전</small><Preview name={name} title={`${i + 1}장 바꾸기 전`} deck={deck} slide={s} step={s.steps - 1} theme={theme} /></div>
                        <div><small>바꾼 뒤</small><Preview name={name} title={`${i + 1}장 바꾼 뒤`} deck={deck} slide={r.slide} step={r.slide.steps - 1} theme={theme} /></div>
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="row">
            <button className="primary" disabled={!chosen.length} onClick={() => onApply(chosen.map((s) => good(s.id)!.slide))}>고른 {chosen.length}장 반영하기</button>
            <button onClick={() => setPhase('pick')}>다시 고르기</button><button onClick={onClose}>모두 버리기</button>
          </div>
        </>
      )}
    </dialog>
  );
}
