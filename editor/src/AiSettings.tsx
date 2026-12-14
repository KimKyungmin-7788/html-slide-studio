import { useEffect, useRef, useState } from 'react';
import { findAis } from './api.ts';
import type { AiInfo, Settings } from './deck.ts';

type Props = { settings: Settings; onSave: (patch: Partial<Settings>) => Promise<void>; onClose: () => void };

export function AiSettings({ settings, onSave, onClose }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const [ais, setAis] = useState<AiInfo[]>();
  const [ai, setAi] = useState(settings.ai);
  const [rules, setRules] = useState(settings.rules);
  const [error, setError] = useState('');
  useEffect(() => { box.current?.showModal(); }, []);
  useEffect(() => { findAis().then(setAis, (e) => setError(e.message)); }, []);

  const save = () => onSave({ ai, rules: rules.filter((r) => r.text.trim()) }).then(onClose, (e) => setError(e.message));
  const put = (i: number, r: Partial<Settings['rules'][number]>) => setRules(rules.map((x, k) => (k === i ? { ...x, ...r } : x)));
  const state = (a: AiInfo) => (a.version === null ? '이 컴퓨터에 설치되어 있지 않습니다.' : a.login ? `버전 ${a.version}, 로그인되어 있습니다.` : '로그인이 필요합니다. 이 프로그램을 열어 로그인해 주세요.');

  return (
    <dialog ref={box} className="settings ai" aria-label="AI와 발표 규칙" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <h2>연결할 AI</h2>
      <div className="levels">
        {!ais && !error && <p className="soft">설치된 AI를 찾는 중입니다.</p>}
        {ais?.map((a) => (
          <label key={a.id}><input type="radio" name="ai" disabled={a.version === null} checked={ai === a.id} onChange={() => setAi(a.id)} /><b>{a.label}</b><span className="soft">{state(a)}</span></label>
        ))}
        {ais && ais.every((a) => a.version === null) && (
          <p className="ai-help">Codex나 Claude Code 가운데 하나가 필요합니다. 설치하고 로그인한 뒤 이 프로그램을 다시 켜 주세요. AI 없이도 장마다 직접 적어 발표를 만들 수 있습니다.</p>
        )}
        {ais?.some((a) => a.version !== null && !a.login) && (
          <p className="ai-help">로그인하려면 터미널(윈도우는 PowerShell)에서 Codex는 <code>codex login</code>, Claude Code는 <code>claude</code>를 실행해 안내를 따르세요.</p>
        )}
        <p className="soft">요청하면 그 장의 글과 대본이 고른 AI 회사로 전송됩니다. 사진은 사진마다 허용한 것만 보냅니다.</p>
      </div>
      <h2>내 발표 규칙</h2>
      <p className="soft">요청할 때마다 켜 둔 규칙을 AI에 함께 알려 줍니다.</p>
      <ul className="ai-rules">
        {rules.map((r, i) => (
          <li key={i} className="row">
            <input type="checkbox" aria-label={`${i + 1}번 규칙 켜기`} checked={r.on} onChange={(e) => put(i, { on: e.target.checked })} />
            <input aria-label={`${i + 1}번 규칙`} value={r.text} onChange={(e) => put(i, { text: e.target.value })} />
            <button onClick={() => setRules(rules.filter((_, k) => k !== i))}>삭제</button>
          </li>
        ))}
      </ul>
      <button onClick={() => setRules([...rules, { text: '', on: true }])}>규칙 추가</button>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row ai-foot"><button className="primary" onClick={save}>저장</button><button onClick={onClose}>{settings.ai ? '그만두기' : '나중에 고르기'}</button></div>
    </dialog>
  );
}
