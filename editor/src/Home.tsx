import { useEffect, useState, type FormEvent } from 'react';
import { createDeck, listDecks } from './api.ts';
import { MODES, type Mode } from './Start.tsx';
import { ThemePicker } from './ThemePicker.tsx';

export function Home({ onAi }: { onAi: () => void }) {
  const [decks, setDecks] = useState<{ name: string; savedAt: number }[]>();
  const [name, setName] = useState('');
  const [mode, setMode] = useState<Mode | ''>('');
  const [theme, setTheme] = useState('1-teal');
  const [error, setError] = useState('');
  useEffect(() => { listDecks().then(setDecks, (e) => setError(e.message)); }, []);

  const create = (e: FormEvent) => {
    e.preventDefault();
    createDeck(name.trim(), theme).then((d) => { location.hash = encodeURIComponent(d.name) + (mode && `/${mode}`); }, (err) => setError(err.message));
  };

  return (
    <main className="home">
      <h1>HTML 슬라이드 스튜디오</h1>
      <form onSubmit={create}>
        <label htmlFor="new-name">새 발표 이름</label>
        <div className="home-new">
          <input id="new-name" value={name} maxLength={80} onChange={(e) => { setName(e.target.value); setError(''); }} />
          <button className="primary" disabled={!name.trim()}>새 발표 만들기</button>
        </div>
        <fieldset className="home-modes">
          <legend className="soft">시작 방법</legend>
          <label className="check"><input type="radio" name="mode" checked={!mode} onChange={() => setMode('')} /><b>장마다 직접 적기</b><span className="soft">장을 하나씩 추가하며 대본을 적습니다.</span></label>
          {(Object.keys(MODES) as Mode[]).map((m) => (
            <label key={m} className="check"><input type="radio" name="mode" checked={mode === m} onChange={() => setMode(m)} /><b>{MODES[m].label}</b><span className="soft">{MODES[m].about}</span></label>
          ))}
        </fieldset>
        <p className="soft">테마 (나중에 바꿀 수 있습니다)</p>
        <ThemePicker value={theme} onPick={setTheme} />
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      <h2>내 발표</h2>
      {decks?.length === 0 && <p className="soft">아직 만든 발표가 없습니다. 위에 이름을 적고 새 발표를 만드세요.</p>}
      <ul className="home-list">
        {decks?.map((d) => (
          <li key={d.name}>
            <a href={`#${encodeURIComponent(d.name)}`}>
              <span>{d.name}</span>
              <small>{new Date(d.savedAt).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })} 저장</small>
            </a>
          </li>
        ))}
      </ul>
      <button onClick={onAi}>AI와 발표 규칙</button>
      <p className="soft">발표는 문서 폴더의 HTML슬라이드 폴더에 저장됩니다.</p>
    </main>
  );
}
