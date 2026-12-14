import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { listThemes, makeTheme } from './api.ts';
import type { Theme } from './deck.ts';

export function ThemePicker({ value, onPick }: { value?: string; onPick: (id: string) => void }) {
  const [themes, setThemes] = useState<Theme[]>([]);
  const [making, setMaking] = useState<'ask' | 'busy'>();
  const [error, setError] = useState('');
  const stop = useRef<AbortController>(null);
  useEffect(() => { listThemes().then(setThemes, () => {}); }, []);
  useEffect(() => () => stop.current?.abort(), []);

  /** 참고 캡처를 AI에 보여 주고 새 테마를 받아 바로 고른다. */
  const make = (file?: File) => {
    if (!file) return;
    stop.current = new AbortController();
    setMaking('busy');
    setError('');
    makeTheme(file, stop.current.signal)
      .then((t) => { setThemes((list) => [...list, t]); onPick(t.id); setMaking(undefined); },
        (e) => { if (!stop.current?.signal.aborted) setError(e.message); setMaking('ask'); });
  };

  return (
    <>
      <div className="themes" role="group" aria-label="테마">
        {themes.map((t) => (
          <button type="button" key={t.id} aria-pressed={t.id === value} onClick={() => onPick(t.id)}>
            <span className="themes-view" style={t.vars as CSSProperties}>
              <b>제목 글씨</b><span>본문 글씨</span><i />
            </span>
            {t.name}
          </button>
        ))}
        {!making && <button type="button" className="themes-make" onClick={() => setMaking('ask')}>참고 캡처로 만들기</button>}
      </div>
      {making && (
        <div className="themes-ask">
          {making === 'busy' ? (
            <div className="row"><span role="status">캡처를 보고 테마를 만드는 중입니다.</span>
              <button type="button" onClick={() => stop.current?.abort()}>그만두기</button></div>
          ) : (
            <>
              <p>마음에 드는 발표 화면의 캡처를 고르면, 연결한 AI가 색·글꼴·카드 모양을 뽑아 새 테마로 저장합니다. 캡처는 AI 회사로 전송되니 학생 얼굴이나 이름이 보이면 가린 캡처를 골라 주세요. 글꼴은 학교안심 글꼴 가운데 비슷한 것으로 고릅니다.</p>
              <div className="row">
                <label className="file">캡처 고르기
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { make(e.target.files?.[0]); e.target.value = ''; }} />
                </label>
                <button type="button" onClick={() => { setMaking(undefined); setError(''); }}>그만두기</button>
              </div>
            </>
          )}
          {error && <p className="error" role="alert">{error}</p>}
        </div>
      )}
    </>
  );
}
