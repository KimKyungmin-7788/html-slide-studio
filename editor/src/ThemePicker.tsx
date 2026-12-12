import { useEffect, useState, type CSSProperties } from 'react';
import { listThemes } from './api.ts';
import type { Theme } from './deck.ts';

export function ThemePicker({ value, onPick }: { value?: string; onPick: (id: string) => void }) {
  const [themes, setThemes] = useState<Theme[]>([]);
  useEffect(() => { listThemes().then(setThemes, () => {}); }, []);
  return (
    <div className="themes" role="group" aria-label="테마">
      {themes.map((t) => (
        <button type="button" key={t.id} aria-pressed={t.id === value} onClick={() => onPick(t.id)}>
          <span className="themes-view" style={t.vars as CSSProperties}>
            <b>제목 글씨</b><span>본문 글씨</span><i />
          </span>
          {t.name}
        </button>
      ))}
    </div>
  );
}
