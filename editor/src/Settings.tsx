import { useEffect, useRef } from 'react';
import type { MotionLevel } from './deck.ts';
import { ThemePicker } from './ThemePicker.tsx';

const LEVELS: [MotionLevel, string, string][] = [
  ['none', '없음', '바로 나타납니다.'],
  ['weak', '약하게', '짧게 서서히 나타납니다.'],
  ['normal', '보통', '올라오며 나타나고, 숫자가 올라가고, 지금 항목이 진해집니다.'],
];

type Props = { theme?: string; level: MotionLevel; onTheme: (id: string) => void; onLevel: (l: MotionLevel) => void; onClose: () => void };

export function Settings({ theme, level, onTheme, onLevel, onClose }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { box.current?.showModal(); }, []);
  return (
    <dialog ref={box} className="settings" aria-label="테마와 움직임" onClose={onClose}>
      <h2>테마</h2>
      <ThemePicker value={theme} onPick={onTheme} />
      <h2>움직임</h2>
      <div className="levels">
        {LEVELS.map(([k, label, note]) => (
          <label key={k}><input type="radio" name="level" checked={level === k} onChange={() => onLevel(k)} /><b>{label}</b><span className="soft">{note}</span></label>
        ))}
      </div>
      <button className="primary" onClick={() => box.current?.close()}>닫기</button>
    </dialog>
  );
}
