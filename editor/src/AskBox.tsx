import { useEffect, useState } from 'react';
import type { Pick } from './api.ts';
import type { AiId } from './deck.ts';

const LABEL: Record<AiId, string> = { codex: 'Codex', claude: 'Claude Code' };
export type Job = { id: string; no: number; at: number; stop: AbortController };
type Props = {
  ai?: AiId | null; no: number; step: number; pick?: Pick; text: string; job?: Job; error: string;
  onText: (t: string) => void; onUnpick: () => void; onAsk: () => void; onAi: () => void;
};

/** 지금 장·단계·짚은 요소가 저절로 붙는 AI 요청 칸 */
export function AskBox({ ai, no, step, pick, text, job, error, onText, onUnpick, onAsk, onAi }: Props) {
  return (
    <section className="ask" aria-label="AI 요청">
      <label htmlFor="ask">이 장에 요청</label>
      <p className="ask-target">{no}장 · {step + 1}단계{pick && <> · <b>{pick.label}</b> <button onClick={onUnpick}>짚기 취소</button></>}</p>
      {!pick && <p className="soft">미리보기에서 제목이나 칸을 누르면 그것만 짚어 요청합니다.</p>}
      <textarea id="ask" rows={3} value={text} placeholder="예: 문구를 짧게 줄여 줘" onChange={(e) => onText(e.target.value)} />
      {error && <p className="error" role="alert">{error}</p>}
      {job ? <Working label={`${job.no}장 작업 중`} job={job} />
        : ai ? <button className="primary" disabled={!text.trim()} onClick={onAsk}>{LABEL[ai]}에 요청</button>
        : <button onClick={onAi}>연결할 AI 고르기</button>}
    </section>
  );
}

export function Working({ label, job }: { label: string; job: { at: number; stop: AbortController } }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  return (
    <div className="row ask-work">
      <span role="status">{label}</span><span className="soft">{Math.max(0, Math.floor((now - job.at) / 1000))}초</span>
      <button onClick={() => job.stop.abort()}>그만두기</button>
    </div>
  );
}
