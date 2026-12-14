import { useRef, useState } from 'react';
import { addImage } from './api.ts';
import { Blur } from './Blur.tsx';
import { BLOCKS, hideName, removeListItem, setBlock, setFree, type BlockType, type Field, type Row, type Slide, type Value } from './deck.ts';
import type { Studio } from './main.tsx';

/** onChange는 늘 가장 최근 장을 받아 고친다(사진을 올리는 사이에 고친 글이 사라지지 않게). */
type Props = { name: string; studio: Studio; slide: Slide; onChange: (f: (s: Slide) => Slide) => void; onStep: (step: number) => void };

export function SlideForm({ name, studio, slide, onChange, onStep }: Props) {
  const { type, data } = slide.block;
  const free = slide.kind === 'free';
  const set = (key: string, value: Value) => onChange((s) => setBlock(s, s.block.type, { ...s.block.data, [key]: value }));
  const form = useRef<HTMLDivElement>(null);
  const [hint, setHint] = useState('');

  /** 글 칸에서 고른 이름의 가운데 글자를 가린다. 입력 칸에 직접 적은 것처럼 바꿔 되돌리기도 된다. */
  const hide = () => {
    const el = document.activeElement;
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) || !form.current?.contains(el)) return setHint('가릴 이름을 글 칸에서 끌어 골라 주세요.');
    const [a, b] = [el.selectionStart ?? 0, el.selectionEnd ?? 0], picked = el.value.slice(a, b);
    if (!/^[^\s{}]{2,5}$/.test(picked)) return setHint('빈칸 없이 이름 두~다섯 글자만 골라 주세요.');
    setHint('');
    el.focus();
    el.setSelectionRange(a, b);
    document.execCommand('insertText', false, hideName(picked));
  };

  return (
    <div className="form" ref={form}>
      <label>화면 종류
        <select value={free ? 'free' : type} onChange={(e) => {
          const v = e.target.value;
          onChange((s) => (v === 'free' ? setFree(s, s.html ?? '') : setBlock(s, v as BlockType, s.block.data)));
        }}>
          {Object.entries(BLOCKS).map(([k, b]) => <option key={k} value={k}>{b.label}</option>)}
          {slide.html !== null && <option value="free">자유 칸</option>}
        </select>
      </label>
      <label>제목
        <input value={slide.title} onChange={(e) => { const title = e.target.value; onChange((s) => ({ ...s, title })); }} />
      </label>
      {!free && (
        <div className="wide row hide-name">
          <button onMouseDown={(e) => e.preventDefault()} onClick={hide}>이름 가운데 글자 가리기</button>
          <span className="soft">{hint || '글 칸에서 이름을 끌어 고른 뒤 누르면, 발표 화면에서 가운데 글자가 흐리게 보입니다.'}</span>
        </div>
      )}
      {free ? <p className="soft wide">자유 칸은 화면을 직접 짠 장입니다. 제목을 고치면 장 목록에만 반영됩니다.</p> : BLOCKS[type].fields.map((f) => {
        if (f.type === 'image') return <ImageField key={f.key} name={name} studio={studio} label={f.label} value={data[f.key] as string} onChange={(v) => set(f.key, v)} />;
        if (f.type === 'list') return <ListField key={f.key} field={f} items={(data[f.key] as string[] | Row[]) ?? []} onStep={onStep}
          onItems={(v) => set(f.key, v)} onRemove={(i) => onChange((s) => removeListItem(s, f.key, i))} />;
        const value = (data[f.key] as string) ?? '';
        return (
          <label key={f.key} className={f.type === 'text' ? 'wide' : ''}>{f.label}
            {f.type === 'text'
              ? <textarea rows={2} value={value} onChange={(e) => set(f.key, e.target.value)} />
              : <input value={value} onChange={(e) => set(f.key, e.target.value)} />}
          </label>
        );
      })}
    </div>
  );
}

type ListProps = {
  field: Extract<Field, { type: 'list' }>; items: string[] | Row[];
  onItems: (v: Value) => void; onRemove: (i: number) => void; onStep: (step: number) => void;
};

function ListField({ field, items, onItems, onRemove, onStep }: ListProps) {
  const { cols, max = Infinity, item = '줄' } = field;
  const put = (i: number, v: string | Row) => onItems(items.map((x, k) => (k === i ? v : x)) as Value);
  return (
    <fieldset className="wide">
      <legend>{field.label}</legend>
      {items.map((t, i) => (
        <div className="row" key={i} onFocus={() => onStep(i + 1)}>
          {cols
            ? cols.map((c) => <input key={c.key} aria-label={`${i + 1}번째 ${item} ${c.label}`} placeholder={c.label} value={(t as Row)[c.key] ?? ''}
                onChange={(e) => put(i, { ...(t as Row), [c.key]: e.target.value })} />)
            : <input aria-label={`${i + 1}번째 ${item}`} value={t as string} onChange={(e) => put(i, e.target.value)} />}
          <button onClick={() => onRemove(i)}>{item} 삭제</button>
        </div>
      ))}
      <button disabled={items.length >= max} onClick={() => { onItems([...items, cols ? {} : ''] as Value); onStep(items.length + 1); }}>{item} 추가</button>
    </fieldset>
  );
}

function ImageField({ name, studio, label, value, onChange }: { name: string; studio: Studio; label: string; value?: string; onChange: (v: string) => void }) {
  const [error, setError] = useState('');
  const [blur, setBlur] = useState(false);
  const pick = (file?: File) => {
    if (!file) return;
    setError('');
    addImage(name, file).then((r) => onChange(r.path), (e) => setError(e.message));
  };
  return (
    <fieldset className="photo">
      <legend>{label}</legend>
      <div className="row">
        {value && <img src={`/play/${encodeURIComponent(name)}/${value}`} alt="" />}
        <label className="file">{value ? '사진 바꾸기' : '사진 고르기'}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {value && !value.endsWith('.gif') && <button onClick={() => setBlur(true)}>흐림 도구</button>}
        {value && <button onClick={() => onChange('')}>빼기</button>}
      </div>
      {blur && value && <Blur name={name} path={value} onSaved={onChange} onClose={() => setBlur(false)} />}
      {value && <label className="photo-ai"><input type="checkbox" checked={studio.settings?.photos[`${name}/${value}`] === true}
        onChange={(e) => studio.change({ photos: { [`${name}/${value}`]: e.target.checked } }).catch((x) => setError(x.message))} />이 사진 AI에 보여 주기</label>}
      {error && <p className="error" role="alert">{error}</p>}
    </fieldset>
  );
}
