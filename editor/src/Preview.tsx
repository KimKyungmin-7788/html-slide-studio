import { useEffect, useRef, useState } from 'react';
import type { Deck, Slide, Theme } from './deck.ts';

/** 장 하나를 보여 주기만 하는 미리보기 */
export function Preview({ name, title, deck, slide, step, theme }: { name: string; title: string; deck: Deck; slide: Slide; step: number; theme?: Theme }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const f = (e: MessageEvent) => { if (e.origin === location.origin && e.source === frame.current?.contentWindow && e.data.hss === 'ready') setReady(true); };
    addEventListener('message', f);
    return () => removeEventListener('message', f);
  }, []);
  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage({ hss: 'deck', theme, deck: { ...deck, slides: [slide] }, si: 0, step }, location.origin);
  }, [ready, deck, slide, step, theme]);
  return <iframe ref={frame} title={title} inert loading="lazy" src={`/play/${encodeURIComponent(name)}/?view=edit`} />;
}
