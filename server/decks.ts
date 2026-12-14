import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { newDeck, type Deck, type Theme } from '../editor/src/deck.ts';
import { hasHistory, slideHistory, snapshot, snapshotSoon } from './history.ts';

export class UserError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

/** 문서 폴더. 윈도우는 문서 폴더를 OneDrive 등으로 옮겨 두는 일이 많아 시스템에 물어본다. */
function documents() {
  if (process.platform !== 'win32') return path.join(os.homedir(), 'Documents');
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', "[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Environment]::GetFolderPath('MyDocuments')"], { encoding: 'utf8', windowsHide: true, timeout: 15_000 }).trim();
    if (out) return out;
  } catch { /* 아래 기본 위치를 쓴다 */ }
  return path.join(os.homedir(), 'Documents');
}
const DOCS = documents();
export const root = () => process.env.HSS_ROOT ?? path.join(DOCS, 'HTML슬라이드');

export function deckDir(name: unknown) {
  // 윈도우에서도 폴더 이름으로 쓸 수 있는 글자만 받는다
  if (typeof name !== 'string' || !name.trim() || name.length > 80 || name !== name.trim() || /[\\/:*?"<>|\x00-\x1f]|^\.|\.$|^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name))
    throw new UserError(400, '발표 이름에는 \\ / : * ? " < > | 를 쓸 수 없고, 점으로 시작하거나 끝날 수 없습니다. CON, NUL 같은 이름도 쓸 수 없습니다.');
  return path.join(root(), name.normalize('NFC'));
}

export async function listDecks() {
  const names = await readdir(root()).catch((e) => { if (e.code === 'ENOENT') return [] as string[]; throw e; });
  const decks = await Promise.all(names.map(async (n) => {
    const s = await stat(path.join(root(), n, 'deck.json')).catch(() => null);
    return s && { name: n.normalize('NFC'), savedAt: s.mtimeMs };
  }));
  return decks.filter((d) => d !== null).sort((a, b) => b.savedAt - a.savedAt);
}

const THEMES = path.join(import.meta.dirname, '../engine/themes');
/** 참고 캡처로 만든 테마는 발표들 옆 .studio/themes에 두어 모든 발표가 함께 쓴다. */
export const myThemes = () => path.join(root(), '.studio', 'themes');

async function readThemes(dir: string) {
  const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith('.json')).sort();
  return Promise.all(files.map(async (f) => ({ file: path.join(dir, f), theme: JSON.parse(await readFile(path.join(dir, f), 'utf8')) as Theme })));
}
const allThemes = async () => [...await readThemes(THEMES), ...await readThemes(myThemes())];

export const listThemes = async (): Promise<Theme[]> => (await allThemes()).map((t) => t.theme);

async function copyTheme(dir: string, id: unknown) {
  const found = (await allThemes()).find((t) => t.theme.id === id);
  if (!found) throw new UserError(400, '없는 테마입니다.');
  await copyFile(found.file, path.join(dir, 'theme/theme.json'));
  return found.theme;
}

export async function setTheme(name: unknown, id: unknown) {
  const dir = deckDir(name);
  if (!await hasHistory(dir)) await snapshot(dir);
  const theme = await copyTheme(dir, id);
  snapshotSoon(dir);
  return theme;
}

const IMAGES: Record<string, string> = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' };

/** 사진을 assets에 넣는다. 같은 이름이 있으면 덮어쓰지 않고 번호를 붙인다. */
export async function addImage(name: unknown, fileName: string, type: string, body: Buffer) {
  const ext = IMAGES[type];
  if (!ext) throw new UserError(415, '사진은 PNG, JPG, WEBP, GIF만 넣을 수 있습니다.');
  const base = path.parse(fileName).name.normalize('NFC').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 60) || '사진';
  for (let n = 1; ; n++) {
    const file = `${base}${n > 1 ? `-${n}` : ''}${ext}`;
    try {
      await writeFile(path.join(deckDir(name), 'assets', file), body, { flag: 'wx' });
      return { path: `assets/${file}` };
    } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; }
  }
}

export const loadHistory = (name: unknown) => slideHistory(deckDir(name));

export async function createDeck(name: unknown, themeId: unknown) {
  const dir = deckDir(name);
  if (!(await listThemes()).some((t) => t.id === themeId)) throw new UserError(400, '없는 테마입니다.');
  await mkdir(root(), { recursive: true });
  await mkdir(dir).catch((e) => { throw e.code === 'EEXIST' ? new UserError(409, '같은 이름의 발표가 이미 있습니다.') : e; });
  await mkdir(path.join(dir, 'assets'));
  await mkdir(path.join(dir, 'theme'));
  await copyTheme(dir, themeId);
  await writeDeck(dir, newDeck(name as string));
  await snapshot(dir);
  return { name: path.basename(dir) };
}

export async function loadDeck(name: unknown): Promise<Deck> {
  return JSON.parse(await readFile(path.join(deckDir(name), 'deck.json'), 'utf8'));
}

export async function saveDeck(name: unknown, deck: Deck) {
  if (!Array.isArray(deck?.slides) || !deck.slides.length) throw new UserError(400, '발표 내용이 올바르지 않아 저장하지 않았습니다.');
  const dir = deckDir(name);
  if (!await hasHistory(dir)) await snapshot(dir); // 저장본이 없던 발표는 고치기 전 모습부터 남긴다
  await writeDeck(dir, deck);
  snapshotSoon(dir);
}

async function writeDeck(dir: string, deck: Deck) {
  const file = path.join(dir, 'deck.json');
  // 쓰다가 멈춰도 원본이 깨지지 않게 옆에 쓴 뒤 바꿔치기한다
  await writeFile(file + '.tmp', JSON.stringify(deck, null, 2) + '\n');
  await rename(file + '.tmp', file);
}
