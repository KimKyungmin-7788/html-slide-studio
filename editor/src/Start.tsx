import { useEffect, useRef, useState } from 'react';
import { addImage, draftDeck, loadDeck, saveDeck, splitScript } from './api.ts';
import { Working } from './AskBox.tsx';
import { mmss, type Deck } from './deck.ts';
import { extractText, FILE_TYPES } from './extract.ts';
import type { Studio } from './main.tsx';
import { planSeconds, planSlides, toPlan, type Unit } from './plan.ts';
import { PlanEditor } from './PlanEditor.tsx';

export type Mode = 'script' | 'topic' | 'files';
export const MODES: Record<Mode, { label: string; about: string }> = {
  script: { label: '써 둔 대본 나누기', about: '전체 대본을 붙여 넣으면 AI가 장과 단계로 나눕니다. 글자는 바뀌지 않습니다.' },
  topic: { label: '주제로 초안 만들기', about: '주제와 길이를 적으면 AI가 장 구성과 대본 초안을 씁니다.' },
  files: { label: '자료로 초안 만들기', about: '문서나 사진을 올리면 AI가 장 구성과 대본 초안을 씁니다.' },
};

type Doc = { name: string; text: string };
type Photo = { path: string; about: string };

/** 새 발표를 대본, 주제, 자료로 시작하는 화면 */
export function Start({ name, mode, studio }: { name: string; mode: Mode; studio: Studio }) {
  const [deck, setDeck] = useState<Deck>();
  const [text, setText] = useState('');
  const [minutes, setMinutes] = useState(10);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [agreed, setAgreed] = useState(false);
  const [reading, setReading] = useState(false);
  const [job, setJob] = useState<{ at: number; stop: AbortController }>();
  const [plan, setPlan] = useState<{ units: Unit[]; reply: string }>();
  const [error, setError] = useState('');
  const working = useRef<AbortController>(null);
  const editor = `#${encodeURIComponent(name)}`;

  useEffect(() => {
    loadDeck(name).then((d) => {
      // 이미 만들기 시작한 발표를 덮어쓰지 않는다
      if (d.slides.length > 1 || d.slides[0].script.length) location.replace(editor); else setDeck(d);
    }, (e) => setError(e.message));
    return () => working.current?.abort();
  }, [name, editor]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (text || docs.length || plan) e.preventDefault(); };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [text, docs, plan]);

  const run = () => {
    const stop = new AbortController();
    working.current = stop;
    setJob({ at: Date.now(), stop });
    setError('');
    (mode === 'script' ? splitScript(name, { text }, stop.signal) : draftDeck(name, { text, minutes, files: docs, photos }, stop.signal))
      .then(setPlan, (e) => { if (!stop.signal.aborted) setError(e.message); })
      .finally(() => setJob(undefined));
  };
  const addFiles = async (files: File[]) => {
    setReading(true);
    setError('');
    const failed: string[] = [];
    for (const f of files) {
      try {
        if (f.type.startsWith('image/')) { const { path } = await addImage(name, f); setPhotos((p) => [...p, { path, about: '' }]); }
        else { const doc = { name: f.name, text: await extractText(f) }; setDocs((d) => [...d, doc]); setAgreed(false); }
      } catch (e) { failed.push((e as Error).message); }
    }
    setError(failed.join('\n'));
    setReading(false);
  };
  const finish = async () => {
    try {
      const slides = planSlides(plan!.units);
      await saveDeck(name, { ...deck!, slides });
      setPlan(undefined); setText(''); setDocs([]);
      location.hash = `${editor}/screens`;
    } catch (e) { setError((e as Error).message); }
  };

  if (!deck) return error ? <main className="home"><p className="error" role="alert">{error}</p><a href="#">처음 화면으로</a></main> : null;
  const slides = plan && toPlan(plan.units);
  const ready = mode === 'files' ? (docs.length > 0 || photos.length > 0) && (!docs.length || agreed) : !!text.trim();

  return (
    <main className="home start">
      <p className="start-top"><a href="#">내 발표</a> <a href={editor}>빈 발표로 편집 화면 열기</a></p>
      <h1>{name}</h1>
      <h2>{slides ? '장과 단계 확인' : MODES[mode].label}</h2>
      {slides ? (
        <>
          {plan!.reply && <p>{plan!.reply}</p>}
          <p className="soft">문장을 누르면 거기서 새 장이나 새 단계를 시작하거나 앞에 이을 수 있습니다. {mode === 'script' ? '대본 글자는 원문 그대로입니다.' : '대본 문장은 만든 뒤 편집 화면에서 고칩니다.'}</p>
          <PlanEditor units={plan!.units} onChange={(units) => setPlan({ ...plan!, units })} />
          <div className="start-foot">
            <p>전체 <b>{slides.length}장</b>, 어림 <b>{mmss(slides.reduce((a, s) => a + planSeconds(s), 0))}</b></p>
            {error && <p className="error" role="alert">{error}</p>}
            <button onClick={() => setPlan(undefined)}>버리고 돌아가기</button>
            <button className="primary" onClick={finish}>이대로 만들기</button>
          </div>
        </>
      ) : (
        <>
          <p className="soft">{MODES[mode].about}</p>
          {mode === 'files' && (
            <>
              <label className="start-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles([...e.dataTransfer.files]); }}>
                <b>{reading ? '파일을 읽는 중입니다' : '파일을 끌어 놓거나 눌러서 고르기'}</b>
                <span className="soft">PDF, hwpx, docx, pptx, txt, md, 사진</span>
                <input type="file" multiple accept={`${FILE_TYPES},.hwp,image/*`} disabled={reading || !!job} onChange={(e) => { addFiles([...e.target.files!]); e.target.value = ''; }} />
              </label>
              {docs.map((d, i) => (
                <fieldset key={i} className="start-item">
                  <div className="row"><b>{d.name}</b><span className="soft">{d.text.length.toLocaleString()}자</span><button onClick={() => setDocs(docs.filter((_, k) => k !== i))}>빼기</button></div>
                  <textarea rows={5} aria-label={`${d.name}에서 꺼낸 글`} value={d.text} onChange={(e) => setDocs(docs.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)))} />
                </fieldset>
              ))}
              {photos.map((p, i) => (
                <fieldset key={p.path} className="start-item start-photo">
                  <img src={`/play/${encodeURIComponent(name)}/${p.path}`} alt="" />
                  <div>
                    <input aria-label={`${p.path.slice(7)} 설명`} placeholder="사진 설명 (예: 교실에서 활동지를 고르는 모습)" value={p.about} onChange={(e) => setPhotos(photos.map((x, k) => (k === i ? { ...x, about: e.target.value } : x)))} />
                    <label className="check"><input type="checkbox" checked={studio.settings?.photos[`${name}/${p.path}`] === true}
                      onChange={(e) => studio.change({ photos: { [`${name}/${p.path}`]: e.target.checked } }).catch((x) => setError(x.message))} />이 사진 AI에 보여 주기</label>
                  </div>
                  <button onClick={() => setPhotos(photos.filter((_, k) => k !== i))}>빼기</button>
                </fieldset>
              ))}
              {docs.length > 0 && (
                <label className="check start-agree"><input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                  <span>위 칸에 보이는 글이 연결한 AI 회사로 전송됩니다. 학생 이름이 있으면 지웠습니다.</span></label>
              )}
            </>
          )}
          <label className="start-text">{mode === 'script' ? '전체 대본' : mode === 'topic' ? '주제와 하고 싶은 말' : '요청 (적지 않아도 됩니다)'}
            <textarea rows={mode === 'script' ? 16 : 5} value={text} onChange={(e) => setText(e.target.value)}
              placeholder={mode === 'script' ? '대본을 통째로 붙여 넣으세요. [클릭]이라고 적어 둔 곳은 단계가 됩니다.' : '예: 동료 교사에게 교실에서 쓰는 AI 활용 방법 세 가지를 소개'} /></label>
          {mode !== 'script' && <label className="start-min">발표 길이 <input type="number" min={1} max={120} value={minutes} onChange={(e) => setMinutes(+e.target.value)} />분</label>}
          {mode === 'script' && <p className="soft">대본은 연결한 AI 회사로 전송됩니다. 학생 이름이 있으면 지우고 넣어 주세요.</p>}
          {error && <p className="error" role="alert">{error}</p>}
          {job ? <Working label={mode === 'script' ? '대본을 나누는 중' : '초안을 쓰는 중'} job={job} />
            : studio.settings?.ai ? <button className="primary" disabled={!ready || reading} onClick={run}>{mode === 'script' ? '장과 단계 나누기' : '초안 만들기'}</button>
            : <button onClick={studio.openAi}>연결할 AI 고르기</button>}
        </>
      )}
    </main>
  );
}
