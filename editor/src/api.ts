import type { AiInfo, AskResult, Deck, ExportCheck, Settings, Slide, Theme } from './deck.ts';
import type { Unit } from './plan.ts';

async function send(method: string, url: string, type?: string, body?: BodyInit, signal?: AbortSignal) {
  const res = await fetch(url, { method, headers: type ? { 'content-type': type } : undefined, body, signal })
    .catch(() => { throw new Error('프로그램과 연결이 끊겼습니다. 프로그램이 켜져 있는지 확인해 주세요.'); });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}
const call = (method: string, url: string, body?: unknown) =>
  body ? send(method, url, 'application/json', JSON.stringify(body)) : send(method, url);

const deckUrl = (name: string) => `/api/decks/${encodeURIComponent(name)}`;
export const listDecks = (): Promise<{ name: string; savedAt: number }[]> => call('GET', '/api/decks');
export const createDeck = (name: string, theme: string): Promise<{ name: string }> => call('POST', '/api/decks', { name, theme });
export const loadDeck = (name: string): Promise<Deck> => call('GET', deckUrl(name));
export const saveDeck = (name: string, deck: Deck) => call('PUT', deckUrl(name), deck);
export const listThemes = (): Promise<Theme[]> => call('GET', '/api/themes');
export const loadTheme = (name: string): Promise<Theme> => call('GET', `/play/${encodeURIComponent(name)}/theme/theme.json`);
export const setTheme = (name: string, id: string): Promise<Theme> => call('PUT', `${deckUrl(name)}/theme`, { id });
export type Past = { at: number; slide: Slide };
export const loadHistory = (name: string): Promise<Record<string, Past[]>> => call('GET', `${deckUrl(name)}/history`);

const MAX_SIDE = 2560;
/** 사진을 올리기 전에 큰 사진은 줄이고, 휴대폰 사진에 숨어 있는 촬영 위치 같은 정보를 뺀다. 움직이는 GIF는 그대로 둔다. */
async function cleanImage(file: File): Promise<Blob> {
  if (file.type === 'image/gif') return file;
  const img = await createImageBitmap(file).catch(() => { throw new Error('사진으로 열 수 없는 파일입니다. JPG나 PNG 파일을 골라 주세요.'); });
  const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k);
  c.height = Math.round(img.height * k);
  const g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('사진을 읽지 못했습니다.'))), file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.9));
}
export const addImage = async (name: string, file: File): Promise<{ path: string }> => {
  const image = await cleanImage(file);
  return send('POST', `${deckUrl(name)}/images?name=${encodeURIComponent(file.name)}`, image.type, image);
};

export const findAis = (): Promise<AiInfo[]> => call('GET', '/api/ais');
export const loadSettings = (): Promise<Settings> => call('GET', '/api/settings');
export const saveSettings = (patch: Partial<Settings>): Promise<Settings> => call('PUT', '/api/settings', patch);
export type Pick = { label: string; html: string };
export const askSlide = (name: string, input: { slide: Slide; no: number; step: number; pick: Pick | null; text: string }, signal: AbortSignal): Promise<AskResult> =>
  send('POST', `${deckUrl(name)}/ask`, 'application/json', JSON.stringify(input), signal);
export type Draft = { units: Unit[]; reply: string };
export const splitScript = (name: string, input: { text: string }, signal: AbortSignal): Promise<Draft> =>
  send('POST', `${deckUrl(name)}/split`, 'application/json', JSON.stringify(input), signal);
export const draftDeck = (name: string, input: { text: string; minutes: number; files: { name: string; text: string }[]; photos: { path: string; about: string }[] }, signal: AbortSignal): Promise<Draft> =>
  send('POST', `${deckUrl(name)}/draft`, 'application/json', JSON.stringify(input), signal);

export const checkExport = (name: string): Promise<ExportCheck> => call('GET', `${deckUrl(name)}/export`);
export const exportDeck = (name: string): Promise<{ folder: string }> => call('POST', `${deckUrl(name)}/export`, {});
export const makeTheme = (file: File, signal: AbortSignal): Promise<Theme> => {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return Promise.reject(new Error('캡처는 PNG, JPG, WEBP만 올릴 수 있습니다.'));
  return cleanImage(file).then((image) => send('POST', '/api/themes', image.type, image, signal));
};
