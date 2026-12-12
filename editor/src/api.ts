import type { Deck, Slide, Theme } from './deck.ts';

async function send(method: string, url: string, type?: string, body?: BodyInit) {
  const res = await fetch(url, { method, headers: type ? { 'content-type': type } : undefined, body })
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
export const addImage = (name: string, file: File): Promise<{ path: string }> =>
  send('POST', `${deckUrl(name)}/images?name=${encodeURIComponent(file.name)}`, file.type || 'image/unknown', file);
