import '../../engine/blocks.js';

export type BlockType = 'cover' | 'section' | 'statement' | 'list' | 'photo' | 'flow' | 'numbers' | 'survey';
export type Row = Record<string, string>;
export type Value = string | string[] | Row[];
export type BlockData = Record<string, Value | undefined>;
/** list에 cols가 있으면 한 줄이 여러 칸(Row)이고, 없으면 글 한 줄이다. */
export type Field = { key: string; label: string; type: 'line' | 'text' | 'image' }
  | { key: string; label: string; type: 'list'; max?: number; item?: string; cols?: { key: string; label: string }[] };
export type Slide = {
  id: string;
  title: string;
  seconds: number;
  steps: number;
  motion: 'on' | 'off';
  kind: 'block' | 'free';
  block: { type: BlockType; data: BlockData };
  html: string | null;
  script: { step: number; text: string }[];
};
export type MotionLevel = 'none' | 'weak' | 'normal';
export type Deck = { version: 1; title: string; theme: string; motion: { level: MotionLevel }; slides: Slide[] };
export type Theme = { id: string; name: string; vars: Record<string, string> };
export type AiId = 'codex' | 'claude';
export type AiInfo = { id: AiId; label: string; version: string | null; login: boolean };
/** photos는 "발표 이름/assets/사진"마다 AI에 보여 줄지. 적혀 있지 않으면 보여 주지 않는다. names는 내보내기 전에 찾을 학생 이름(이 컴퓨터에만 둔다). */
export type Settings = { ai: AiId | null; rules: { text: string; on: boolean }[]; photos: Record<string, boolean>; names: string[] };
export type AskResult = { slide: Slide; reply: string; photos: string[] };

export const BLOCKS = (globalThis as unknown as {
  HSS_BLOCKS: Record<BlockType, { label: string; fields: Field[]; steps: (d: BlockData) => number }>;
}).HSS_BLOCKS;

export function newSlide(type: BlockType, title: string): Slide {
  return {
    id: crypto.randomUUID().slice(0, 8), title, seconds: 60, steps: BLOCKS[type].steps({}), motion: 'on',
    kind: 'block', block: { type, data: {} }, html: null, script: [],
  };
}

export function newDeck(title: string): Deck {
  return { version: 1, title, theme: 'theme/theme.json', motion: { level: 'weak' }, slides: [newSlide('cover', title)] };
}

export const scriptAt = (s: Slide, step: number) => s.script.find((r) => r.step === step)?.text ?? '';

/** 대본 줄을 합치거나 옮길 때 쓴다. 적어 둔 글은 버리지 않고 같은 단계끼리 줄을 바꿔 잇는다. */
function moveScript(script: Slide['script'], to: (step: number) => number) {
  const byStep = new Map<number, string>();
  for (const r of [...script].sort((a, b) => a.step - b.step)) {
    const k = to(r.step);
    byStep.set(k, byStep.has(k) ? `${byStep.get(k)}\n${r.text}` : r.text);
  }
  return [...byStep].map(([step, text]) => ({ step, text }));
}

export function setScript(s: Slide, step: number, text: string): Slide {
  const rest = s.script.filter((r) => r.step !== step);
  return { ...s, script: (text ? [...rest, { step, text }] : rest).sort((a, b) => a.step - b.step) };
}

/** 단계 수를 맞춘다. 단계가 줄면 넘친 대본은 마지막 단계에 붙인다. */
const setSteps = (s: Slide, steps: number): Slide => ({ ...s, steps, script: moveScript(s.script, (k) => Math.min(k, steps - 1)) });

export function setBlock(s: Slide, type: BlockType, data: BlockData): Slide {
  return setSteps({ ...s, kind: 'block', block: { type, data } }, BLOCKS[type].steps(data));
}

/** 자유 칸으로 바꾼다. 단계 수는 HTML에 적힌 가장 큰 단계로 정한다. */
export function setFree(s: Slide, html: string): Slide {
  const steps = [...html.matchAll(/\sdata-(?:from|on|at)="([\d,]+)"/g)].flatMap((m) => m[1].split(',').map(Number));
  return setSteps({ ...s, kind: 'free', html }, 1 + Math.max(0, ...steps));
}

/** 목록 한 줄을 지운다. 그 줄의 대본은 바로 앞 단계에 붙고 뒤 단계는 하나씩 당겨진다. */
export function removeListItem(s: Slide, key: string, index: number): Slide {
  const items = (s.block.data[key] as string[] | Row[]).filter((_, i) => i !== index) as Value;
  const script = moveScript(s.script, (k) => (k > index ? k - 1 : k));
  return setBlock({ ...s, script }, s.block.type, { ...s.block.data, [key]: items });
}

/** 대본 글자만 이어 붙인 것. 단계가 옮겨져도 글자가 그대로인지 볼 때 쓴다. */
export const letters = (s: Slide) => s.script.map((r) => r.text).join('').replace(/\s/g, '');

export const totalSeconds = (d: Deck) => d.slides.reduce((a, s) => a + s.seconds, 0);
export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** 이름의 가운데 글자를 {{ }}로 감싼다. 발표 화면은 감싼 글자를 흐리게 보이고, 내보낼 때는 그 글자를 ○로 바꾼다. 두 글자 이름은 뒷글자를 가린다. */
export const hideName = (name: string) => (name.length === 2 ? `${name[0]}{{${name[1]}}}` : `${name[0]}{{${name.slice(1, -1)}}}${name.at(-1)}`);

export type ExportCheck = { size: number; photos: { path: string; slides: number[] }[]; names: { no: number; name: string; where: string }[] };
