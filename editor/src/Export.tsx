import { useEffect, useRef, useState } from 'react';
import { checkExport, exportDeck } from './api.ts';
import { Blur } from './Blur.tsx';
import type { ExportCheck } from './deck.ts';
import type { Studio } from './main.tsx';

type Props = {
  name: string; studio: Studio;
  ready: () => Promise<void>; // 고친 것을 먼저 저장한다
  onPhoto: (from: string, to: string) => void; onHide: (no: number, name: string) => void; onGo: (no: number) => void; onClose: () => void;
};

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)}MB`;

/** 점검 목록(용량, 사진 속 얼굴, 화면 글자 속 이름)을 모두 확인해야 발표 폴더를 내보낸다. */
export function Export({ name, studio, ready, onPhoto, onHide, onGo, onClose }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const [check, setCheck] = useState<ExportCheck>();
  const [ok, setOk] = useState<Record<string, boolean>>({});
  const [names, setNames] = useState((studio.settings?.names ?? []).join('\n'));
  const [blur, setBlur] = useState<string>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const play = `/play/${encodeURIComponent(name)}/`;

  const refresh = () => ready().then(() => checkExport(name)).then(setCheck, (e) => setError(e.message));
  useEffect(() => { box.current?.showModal(); refresh(); }, []);

  const saveNames = () => studio.change({ names: [...new Set(names.split('\n').map((n) => n.trim()).filter(Boolean))] }).then(refresh, (e) => setError(e.message));
  const keys = check ? [...check.photos.map((p) => p.path), ...check.names.map((n) => `${n.no}/${n.name}`)] : [];
  const left = keys.filter((k) => !ok[k]).length;
  const run = () => {
    setBusy(true);
    setError('');
    ready().then(() => exportDeck(name)).then((r) => setDone(r.folder), (e) => setError(e.message)).finally(() => setBusy(false));
  };
  const toggle = (k: string) => setOk({ ...ok, [k]: !ok[k] });

  return (
    <dialog ref={box} className="settings export" aria-label="내보내기" onClose={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <h2>내보내기 전 점검</h2>
      {!check && !error && <p className="soft">점검하는 중입니다.</p>}
      {check && (
        <>
          <p>전체 용량 <b>{mb(check.size)}</b> <span className="soft">사진과 글꼴을 모두 담은 크기입니다.</span></p>

          <h3>사진 {check.photos.length}장</h3>
          {check.photos.length ? <p className="soft">학생 얼굴이나 이름이 보이면 흐림 도구로 가리세요. 사진마다 확인한 뒤 표시해 주세요.</p> : <p className="soft">쓴 사진이 없습니다.</p>}
          <div className="export-photos">
            {check.photos.map((p) => (
              <div key={p.path} className="export-photo">
                <img src={`${play}${p.path}`} alt="" />
                <small>{p.slides.map((n) => `${n}장`).join(', ')}</small>
                <button onClick={() => setBlur(p.path)}>흐림 도구</button>
                <label className="check"><input type="checkbox" checked={!!ok[p.path]} onChange={() => toggle(p.path)} />얼굴·이름 없음 또는 가림</label>
              </div>
            ))}
          </div>

          <h3>화면 글자 속 이름</h3>
          <label className="export-names">찾을 학생 이름 (한 줄에 하나. 이 컴퓨터에만 저장하고 AI에 보내지 않습니다)
            <textarea rows={3} value={names} onChange={(e) => setNames(e.target.value)} />
          </label>
          <button onClick={saveNames}>이름 저장하고 다시 찾기</button>
          {!studio.settings?.names.length ? <p className="soft">적어 둔 이름이 없어 찾지 않았습니다.</p>
            : !check.names.length ? <p className="soft">적어 둔 이름이 발표에 없습니다. 가린 이름은 세지 않습니다.</p> : (
            <ul className="export-found">
              {check.names.map((n) => (
                <li key={`${n.no}/${n.name}`} className="row">
                  <span>{n.no ? `${n.no}장` : ''} {n.where}: <b>{n.name}</b></span>
                  {n.no > 0 && <button onClick={() => { onHide(n.no, n.name); setTimeout(refresh, 0); }}>이 장에서 가리기</button>}
                  {n.no > 0 && <button onClick={() => { onGo(n.no); box.current?.close(); }}>이 장으로</button>}
                  <label className="check"><input type="checkbox" checked={!!ok[`${n.no}/${n.name}`]} onChange={() => toggle(`${n.no}/${n.name}`)} />동의를 받아 그대로 둠</label>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {done ? <p role="status" className="export-done">다운로드 폴더에 ‘{done.split(/[\\/]/).pop()}’ 폴더를 만들었습니다. 폴더 안의 index.html을 두 번 누르면 인터넷 없이 발표가 열립니다.</p> : null}
      <div className="row">
        <button className="primary" disabled={!check || left > 0 || busy} onClick={run}>{busy ? '만드는 중' : '발표 폴더 내보내기'}</button>
        <button onClick={() => window.open(`${play}?view=print`, 'hss-print')}>대본 인쇄본</button>
        <button onClick={() => box.current?.close()}>닫기</button>
      </div>
      {check && left > 0 && <p className="soft">확인할 항목이 {left}개 남았습니다.</p>}
      <p className="soft">대본 인쇄본은 인쇄 창에서 ‘PDF로 저장’을 고르면 PDF가 됩니다.</p>
      {blur && <Blur name={name} path={blur} onClose={() => setBlur(undefined)}
        onSaved={(to) => { onPhoto(blur, to); setOk({ ...ok, [blur]: false, [to]: true }); setTimeout(refresh, 0); }} />}
    </dialog>
  );
}
