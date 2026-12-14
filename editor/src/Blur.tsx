import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { addImage } from './api.ts';

type Box = { x: number; y: number; w: number; h: number }; // 사진 픽셀 기준
const LEVELS = [['약하게', 1], ['보통', 2], ['강하게', 4]] as const;

/** 사진 위를 끌어 흐릴 곳을 고르고, 흐린 사진을 새 파일로 저장한다. 원본은 지우지 않고 장에서만 바꿔 끼운다. */
export function Blur({ name, path, onSaved, onClose }: { name: string; path: string; onSaved: (path: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement>();
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [drag, setDrag] = useState<Box>();
  const [level, setLevel] = useState(2);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { box.current?.showModal(); }, []);
  useEffect(() => {
    const im = new Image();
    im.onload = () => setImg(im);
    im.onerror = () => setError('사진을 열지 못했습니다.');
    im.src = `/play/${encodeURIComponent(name)}/${path}`;
  }, [name, path]);

  /** 사진 크기에 맞춘 흐림 반지름. 큰 사진도 같은 정도로 흐려진다. */
  const radius = (im: HTMLImageElement) => Math.max(im.naturalWidth, im.naturalHeight) / 100 * level;
  const paint = (c: HTMLCanvasElement, im: HTMLImageElement, list: Box[]) => {
    const g = c.getContext('2d')!, k = c.width / im.naturalWidth;
    g.drawImage(im, 0, 0, c.width, c.height);
    for (const b of list) {
      g.save();
      g.beginPath();
      g.rect(b.x * k, b.y * k, b.w * k, b.h * k);
      g.clip();
      g.filter = `blur(${radius(im) * k}px)`;
      g.drawImage(im, 0, 0, c.width, c.height);
      g.restore();
    }
    return g;
  };

  useEffect(() => {
    const c = view.current;
    if (!c || !img) return;
    const k = Math.min(1, 900 / img.naturalWidth, 520 / img.naturalHeight);
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    const g = paint(c, img, boxes);
    g.strokeStyle = '#1F6F6B';
    g.lineWidth = 2;
    for (const b of [...boxes, ...(drag ? [drag] : [])]) g.strokeRect(b.x * k, b.y * k, b.w * k, b.h * k);
  });

  const at = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), k = img!.naturalWidth / r.width;
    return { x: Math.max(0, Math.min(r.width, e.clientX - r.left)) * k, y: Math.max(0, Math.min(r.height, e.clientY - r.top)) * k };
  };
  const start = useRef<{ x: number; y: number }>(null);
  const down = (e: PointerEvent<HTMLCanvasElement>) => { if (!img) return; e.currentTarget.setPointerCapture(e.pointerId); start.current = at(e); };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!start.current) return;
    const p = at(e), s = start.current;
    setDrag({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) });
  };
  const up = () => {
    if (drag && drag.w > 4 && drag.h > 4) setBoxes([...boxes, drag]);
    start.current = null;
    setDrag(undefined);
  };

  const save = () => {
    if (!img) return;
    setBusy(true);
    setError('');
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    paint(c, img, boxes);
    const base = path.slice(7).replace(/\.[^.]+$/, '');
    c.toBlob((b) => {
      if (!b) { setBusy(false); return setError('흐린 사진을 만들지 못했습니다.'); }
      addImage(name, new File([b], `${base}-흐림.jpg`, { type: 'image/jpeg' }))
        .then((r) => { onSaved(r.path); box.current?.close(); }, (e) => { setBusy(false); setError(e.message); });
    }, 'image/jpeg', 0.92);
  };

  return (
    <dialog ref={box} className="settings blur" aria-label="흐림 도구" onClose={onClose}>
      <h2>흐림 도구</h2>
      <p className="soft">얼굴이나 이름이 보이는 곳을 끌어서 네모로 고르세요. 여러 곳을 고를 수 있습니다. 원본 사진은 그대로 두고, 흐린 사진을 새로 저장해 이 장에 바꿔 넣습니다.</p>
      <canvas ref={view} className="blur-view" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      <div className="row blur-tools">
        <span>흐림 정도</span>
        {LEVELS.map(([label, v]) => <label key={v} className="check"><input type="radio" name="blur" checked={level === v} onChange={() => setLevel(v)} />{label}</label>)}
        <button disabled={!boxes.length} onClick={() => setBoxes(boxes.slice(0, -1))}>마지막 네모 빼기</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button className="primary" disabled={!boxes.length || busy} onClick={save}>{busy ? '저장하는 중' : '흐린 사진 저장'}</button>
        <button onClick={() => box.current?.close()}>그만두기</button>
      </div>
    </dialog>
  );
}
