import { newSlide, setBlock, type Slide } from './deck.ts';

/** 대본을 문장으로 나눈 조각. mark는 여기서 새 장이나 새 단계가 시작되는지이다.
    AI는 글을 다시 쓰지 않고 시작하는 문장 번호만 답하므로 글자가 바뀌지 않는다. */
export type Unit = { text: string; mark: 'slide' | 'step' | 'join'; title?: string; point?: string; photo?: string };
export type PlanStep = { at: number; units: Unit[] };
export type PlanSlide = { at: number; title: string; photo?: string; steps: PlanStep[] };

const SPEED = 4.3; // 1초에 말하는 글자 수(빈칸 빼고). 2026년 성과보고회 대본에서 시연이 없는 장의 값
const bare = (s: string) => s.replace(/\s/g, '');

/** 줄바꿈, 문장 끝, [클릭] 앞에서 나눈다. 이어 붙이면 원래 글이 된다. */
export function splitUnits(text: string): string[] {
  const out: string[] = [];
  for (const t of text.replace(/\r\n?/g, '\n').trim().split(/(?<=\n)|(?<=[.?!…][”"’')\]]*[ \t]+)|(?=\[클릭\])/)) {
    if (t.trim() || !out.length) out.push(t); else out[out.length - 1] += t;
  }
  return out;
}

export function toPlan(units: Unit[]): PlanSlide[] {
  const slides: PlanSlide[] = [];
  units.forEach((u, at) => {
    if (u.mark === 'slide' || !slides.length) slides.push({ at, title: u.title ?? '', photo: u.photo, steps: [{ at, units: [u] }] });
    else if (u.mark === 'step') slides.at(-1)!.steps.push({ at, units: [u] });
    else slides.at(-1)!.steps.at(-1)!.units.push(u);
  });
  return slides;
}

export const planSeconds = (s: PlanSlide) =>
  Math.max(5, Math.round(bare(s.steps.flatMap((x) => x.units.map((u) => u.text)).join('').replaceAll('[클릭]', '')).length / SPEED / 5) * 5);

const pointOf = (s: PlanStep) => {
  const t = s.units[0].text.replace('[클릭]', '').trim();
  return s.units[0].point || (t.length > 24 ? `${t.slice(0, 24)}…` : t);
};

/** 첫 장은 표지, 한 단계짜리 장은 큰 문장, 나머지는 단계별 목록으로 만든다. 알맞은 화면은 그다음에 AI가 고른다. */
export function planSlides(units: Unit[]): Slide[] {
  const slides = toPlan(units).map((p, i): Slide => {
    const base = { ...newSlide('cover', p.title), seconds: planSeconds(p), steps: p.steps.length, script: p.steps.map((s, step) => ({ step, text: s.units.map((u) => u.text).join('').trim() })) };
    const photo = p.photo ? { photo1: p.photo } : {};
    if (p.steps.length > 1) return setBlock(base, 'list', { ...photo, items: p.steps.slice(1).map(pointOf) });
    if (p.photo) return setBlock(base, 'photo', photo);
    return i === 0 ? setBlock(base, 'cover', {}) : setBlock(base, 'statement', { text: pointOf(p.steps[0]) });
  });
  const after = slides.flatMap((s) => s.script.map((r) => r.text)).join('');
  if (bare(after) !== bare(units.map((u) => u.text).join(''))) throw new Error('나눈 대본이 원문과 달라 만들지 않았습니다.');
  return slides;
}
