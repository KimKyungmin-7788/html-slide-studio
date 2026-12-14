import { useState, type KeyboardEvent } from 'react';
import { mmss } from './deck.ts';
import { planSeconds, toPlan, type Unit } from './plan.ts';

/** 장·단계 경계를 고친다. 문장을 누르면 거기서 새 장이나 새 단계를 시작하거나 앞에 이을 수 있다. 글자는 고칠 수 없다. */
export function PlanEditor({ units, onChange }: { units: Unit[]; onChange: (u: Unit[]) => void }) {
  const [picked, setPicked] = useState<number>();
  const put = (at: number, u: Partial<Unit>) => onChange(units.map((x, i) => (i === at ? { ...x, ...u } : x)));
  const mark = (m: Unit['mark']) => { put(picked!, { mark: m }); setPicked(undefined); };
  const plan = toPlan(units);

  return (
    <ol className="plan">
      {plan.map((s, i) => (
        <li key={s.at} className="plan-slide">
          <div className="plan-head">
            <b>{i + 1}장</b>
            <input aria-label={`${i + 1}장 제목`} value={s.title} placeholder="제목을 적으세요" onChange={(e) => put(s.at, { title: e.target.value })} />
            <small>{mmss(planSeconds(s))}</small>
          </div>
          {s.photo && <p className="soft">사진: {s.photo.slice(7)}</p>}
          <ol>
            {s.steps.map((st, k) => (
              <li key={st.at} className="plan-step">
                <small>{k + 1}단계</small>
                <div>
                  <p>{st.units.map((u, n) => {
                    const at = st.at + n;
                    const pick = () => setPicked(at === picked ? undefined : at);
                    return <span key={at} role="button" tabIndex={0} aria-pressed={at === picked} onClick={pick}
                      onKeyDown={(e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }}>{n === st.units.length - 1 ? u.text.trimEnd() : u.text}</span>;
                  })}</p>
                  {picked !== undefined && picked >= st.at && picked < st.at + st.units.length && (
                    <div className="row plan-tools">
                      <button disabled={units[picked].mark === 'slide'} onClick={() => mark('slide')}>여기서 새 장</button>
                      <button disabled={picked === 0 || units[picked].mark === 'step'} onClick={() => mark('step')}>여기서 새 단계</button>
                      <button disabled={picked === 0 || units[picked].mark === 'join'} onClick={() => mark('join')}>앞에 잇기</button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </li>
      ))}
    </ol>
  );
}
