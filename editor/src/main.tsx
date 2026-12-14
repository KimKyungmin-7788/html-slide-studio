import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../engine/fonts.css';
import { AiSettings } from './AiSettings.tsx';
import { loadSettings, saveSettings } from './api.ts';
import './app.css';
import type { Settings } from './deck.ts';
import { Editor } from './Editor.tsx';
import { Home } from './Home.tsx';
import { MODES, Start, type Mode } from './Start.tsx';

// 주소 #발표이름 이면 편집 화면, #발표이름/시작방법 이면 시작 화면, 없으면 처음 화면
const fromHash = () => location.hash.slice(1).split('/').map(decodeURIComponent);

/** AI와 발표 규칙은 모든 발표가 함께 쓴다. */
export type Studio = { settings?: Settings; change: (patch: Partial<Settings>) => Promise<void>; openAi: () => void };

function App() {
  const [[name, sub], setPlace] = useState(fromHash);
  const [settings, setSettings] = useState<Settings>();
  const [aiOpen, setAiOpen] = useState(false);
  useEffect(() => {
    const f = () => setPlace(fromHash());
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  // 처음 쓰는 사람에게는 AI 고르기부터 보여 준다
  useEffect(() => { loadSettings().then((s) => { setSettings(s); if (!s.ai) setAiOpen(true); }, () => {}); }, []);

  const studio: Studio = { settings, change: (patch) => saveSettings(patch).then(setSettings), openAi: () => setAiOpen(true) };
  return (
    <>
      {!name ? <Home onAi={studio.openAi} /> : sub in MODES ? <Start key={name} name={name} mode={sub as Mode} studio={studio} />
        : <Editor key={name} name={name} studio={studio} screens={sub === 'screens'} />}
      {aiOpen && settings && <AiSettings settings={settings} onSave={studio.change} onClose={() => setAiOpen(false)} />}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
