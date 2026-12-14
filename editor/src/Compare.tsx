import { useEffect, useRef, useState } from 'react';
import { BLOCKS, letters, mmss, scriptAt, type AskResult, type Deck, type Slide, type Theme } from './deck.ts';
import { wordDiff } from './diff.ts';
import { Preview } from './Preview.tsx';

const kindOf = (s: Slide) => (s.kind === 'free' ? '자유 칸' : BLOCKS[s.block.type].label);

type Props = {
  name: string; deck: Deck; theme?: Theme; no: number; before: Slide; result: AskResult;
  edited: boolean; onAccept: () => void; onReject: () => void;
};

/** AI가 바꾼 장을 전·후로 보여 주고, 반영하기를 눌러야 바꾼다. */
export function Compare({ name, deck, theme, no, before, result, edited, onAccept, onReject }: Props) {
  const after = result.slide;
  const box = useRef<HTMLDialogElement>(null);
  const steps = Math.max(before.steps, after.steps);
  const [step, setStep] = useState(steps - 1);
  useEffect(() => { box.current?.showModal(); }, []);

  const same = JSON.stringify(before) === JSON.stringify(after);
  const facts = [
    ['화면 종류', kindOf(before), kindOf(after)], ['제목', before.title, after.title],
    ['어림 시간', mmss(before.seconds), mmss(after.seconds)], ['단계 수', `${before.steps}`, `${after.steps}`],
  ].filter(([, a, b]) => a !== b);
  const changed = Array.from({ length: steps }, (_, k) => k).filter((k) => scriptAt(before, k) !== scriptAt(after, k));

  return (
    <dialog ref={box} className="settings compare" aria-label={`${no}장 전·후 비교`} onCancel={(e) => { e.preventDefault(); onReject(); }}>
      <h2>{no}장 전·후 비교</h2>
      <p>{result.reply}</p>
      <div className="compare-views">
        <div><b>바꾸기 전</b><Preview name={name} title="바꾸기 전" deck={deck} slide={before} step={Math.min(step, before.steps - 1)} theme={theme} /></div>
        <div><b>바꾼 뒤</b><Preview name={name} title="바꾼 뒤" deck={deck} slide={after} step={Math.min(step, after.steps - 1)} theme={theme} /></div>
      </div>
      {steps > 1 && (
        <div className="steps"><b>{step + 1}단계</b><div role="group" aria-label="단계">
          {Array.from({ length: steps }, (_, k) => <button key={k} aria-label={`${k + 1}단계`} aria-current={k === step} onClick={() => setStep(k)}>{k + 1}</button>)}
        </div></div>
      )}
      {facts.length > 0 && <ul className="compare-facts">{facts.map(([k, a, b]) => <li key={k}><span className="soft">{k}</span> <del>{a || '없음'}</del> <ins>{b || '없음'}</ins></li>)}</ul>}
      {changed.length === 0 ? <p className="soft">대본은 그대로입니다.</p> : (
        <div className="compare-script">
          <b>{letters(before) === letters(after) ? '대본 글자는 그대로이고 단계만 옮겼습니다' : '대본 글자가 바뀝니다'}</b>
          {changed.map((k) => (
            <p key={k}><small>{k + 1}단계</small>{wordDiff(scriptAt(before, k), scriptAt(after, k)).map(([t, text], i) => (t === 'same' ? text : t === 'del' ? <del key={i}>{text}</del> : <ins key={i}>{text}</ins>))}</p>
          ))}
        </div>
      )}
      <p className="soft">AI에 보낸 사진: {result.photos.length ? result.photos.join(', ') : '없음'}</p>
      {edited && <p className="error" role="alert">요청한 뒤에 이 장을 고쳤습니다. 반영하면 그 사이 고친 내용이 없어집니다. 없어진 모습은 ‘지난 모습’에서 찾을 수 있습니다.</p>}
      {same && <p className="soft">바뀐 것이 없습니다.</p>}
      <div className="row">
        {same ? <button className="primary" onClick={onReject}>닫기</button>
          : <><button className="primary" onClick={onAccept}>반영하기</button><button onClick={onReject}>버리기</button></>}
      </div>
    </dialog>
  );
}
