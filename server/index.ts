import { execFile } from 'node:child_process';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { addImage, createDeck, listDecks, listThemes, loadDeck, loadHistory, saveDeck, setTheme, deckDir, UserError } from './decks.ts';
import { findAis } from './ai.ts';
import { askSlide } from './ask.ts';
import { flushSnapshots } from './history.ts';
import { draftDeck, splitScript } from './start.ts';
import { loadSettings, saveSettings } from './settings.ts';
import { checkExport, exportDeck } from './export.ts';
import { makeTheme } from './themes.ts';

const APP = path.join(import.meta.dirname, '..');
const PORT = Number(process.env.HSS_PORT ?? 4850);
const HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.otf': 'font/otf', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
};
const MAX_IMAGE = 20 * 1024 * 1024;
const OPEN = process.argv.includes('--open'); // 바탕화면 아이콘으로 켜면 브라우저도 연다
const openBrowser = () => execFile(process.platform === 'win32' ? 'explorer.exe' : 'open', [`http://127.0.0.1:${PORT}/`], () => {});
// 자유 칸 HTML에 섞인 스크립트나 바깥 주소는 실행하거나 불러오지 않는다
const PLAY_CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";

async function sendFile(res: http.ServerResponse, root: string, rel: string) {
  const file = path.resolve(root, rel);
  if (!file.startsWith(path.resolve(root) + path.sep)) throw new UserError(404, '파일이 없습니다.');
  const body = await readFile(file);
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' }).end(body);
}

function sendJson(res: http.ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'content-type': TYPES['.json'], 'cache-control': 'no-store' }).end(JSON.stringify(data));
}

async function readJson(req: http.IncomingMessage) {
  // 다른 사이트가 몰래 보내는 요청은 이 형식을 쓸 수 없다
  if (req.headers['content-type'] !== 'application/json') throw new UserError(415, '잘못된 요청입니다.');
  return JSON.parse((await readBody(req)).toString('utf8'));
}

async function readBody(req: http.IncomingMessage, max = Infinity) {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size <= max) parts.push(c as Buffer);
  }
  if (size > max) throw new UserError(413, '사진 한 장은 20MB까지 넣을 수 있습니다.');
  return Buffer.concat(parts);
}

async function handle(req: http.IncomingMessage, res: http.ServerResponse) {
  if (!HOSTS.includes(req.headers.host ?? '')) throw new UserError(403, '이 컴퓨터에서만 열 수 있습니다.');
  const url = new URL(req.url!, `http://${req.headers.host}`);
  const [top, name, ...rest] = url.pathname.slice(1).split('/').map(decodeURIComponent);

  if (top === 'api' && name === 'decks') {
    if (!rest.length && req.method === 'GET') return sendJson(res, 200, await listDecks());
    if (!rest.length && req.method === 'POST') return sendJson(res, 201, await readJson(req).then((b) => createDeck(b.name, b.theme)));
    if (rest.length === 1 && req.method === 'GET') return sendJson(res, 200, await loadDeck(rest[0]));
    if (rest.length === 1 && req.method === 'PUT') { await saveDeck(rest[0], await readJson(req)); return sendJson(res, 200, { ok: true }); }
    if (rest[1] === 'theme' && req.method === 'PUT') return sendJson(res, 200, await setTheme(rest[0], (await readJson(req)).id));
    const work = { ask: askSlide, split: splitScript, draft: draftDeck }[rest[1]];
    if (work && req.method === 'POST') {
      const stop = new AbortController();
      res.on('close', () => stop.abort()); // 화면에서 그만두거나 닫으면 AI도 멈춘다
      return sendJson(res, 200, await work(rest[0], await readJson(req), stop.signal));
    }
    if (rest[1] === 'history' && req.method === 'GET') return sendJson(res, 200, await loadHistory(rest[0]));
    if (rest[1] === 'export' && req.method === 'GET') return sendJson(res, 200, await checkExport(rest[0]));
    if (rest[1] === 'export' && req.method === 'POST') { await readJson(req); return sendJson(res, 201, await exportDeck(rest[0])); }
    if (rest[1] === 'images' && req.method === 'POST') {
      // image/* 형식의 요청도 다른 사이트가 몰래 보낼 수 없다
      const type = req.headers['content-type'] ?? '';
      if (!type.startsWith('image/')) throw new UserError(415, '사진 파일이 아닙니다.');
      return sendJson(res, 201, await addImage(rest[0], url.searchParams.get('name') ?? '', type, await readBody(req, MAX_IMAGE)));
    }
  }
  if (top === 'api' && name === 'ais' && req.method === 'GET') return sendJson(res, 200, await findAis());
  if (top === 'api' && name === 'settings') {
    if (req.method === 'GET') return sendJson(res, 200, await loadSettings());
    if (req.method === 'PUT') return sendJson(res, 200, await saveSettings(await readJson(req)));
  }
  if (top === 'api' && name === 'themes' && req.method === 'GET') return sendJson(res, 200, await listThemes());
  if (top === 'api' && name === 'themes' && req.method === 'POST') {
    const type = req.headers['content-type'] ?? '';
    if (!type.startsWith('image/')) throw new UserError(415, '사진 파일이 아닙니다.');
    const stop = new AbortController();
    const body = await readBody(req, MAX_IMAGE);
    res.on('close', () => stop.abort());
    return sendJson(res, 201, await makeTheme(type, body, stop.signal));
  }
  if (req.method !== 'GET') throw new UserError(405, '잘못된 요청입니다.');
  if (top === 'engine') return sendFile(res, path.join(APP, 'engine'), [name, ...rest].join('/'));
  if (top === 'cmaps') return sendFile(res, path.join(APP, 'node_modules/pdfjs-dist/cmaps'), name); // 한글 PDF의 글자표
  if (top === 'play' && name) {
    if (!rest.length) return void res.writeHead(302, { location: `/play/${encodeURIComponent(name)}/` }).end();
    const rel = rest.join('/');
    if (!rel) { res.setHeader('content-security-policy', PLAY_CSP); return sendFile(res, path.join(APP, 'engine'), 'play.html'); }
    if (rel === 'deck.json' || /^(assets|theme)\//.test(rel)) return sendFile(res, deckDir(name), rel);
    throw new UserError(404, '파일이 없습니다.');
  }
  return sendFile(res, path.join(APP, 'editor/dist'), top ? [top, name, ...rest].filter((x) => x !== undefined).join('/') : 'index.html');
}

http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    if (e instanceof UserError) return sendJson(res, e.status, { error: e.message });
    if (e.code === 'ENOENT') return sendJson(res, 404, { error: '파일이 없습니다.' });
    console.error(e);
    sendJson(res, 500, { error: '프로그램에 문제가 생겼습니다.' });
  });
}).on('error', (e: NodeJS.ErrnoException) => {
  // 아이콘을 두 번 누른 경우: 이미 켜져 있는 화면을 열고 끝낸다
  if (e.code !== 'EADDRINUSE') throw e;
  console.log('이미 켜져 있습니다. 편집 화면을 엽니다.');
  if (OPEN) openBrowser();
  setTimeout(() => process.exit(), 500);
}).listen(PORT, '127.0.0.1', () => {
  console.log(`HTML 슬라이드 스튜디오: http://127.0.0.1:${PORT}`);
  console.log('이 창을 닫으면 프로그램이 꺼집니다. 발표는 문서 폴더의 HTML슬라이드 폴더에 있습니다.');
  if (OPEN) openBrowser();
});

// 끌 때 아직 남기지 않은 저장본을 마저 남긴다
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.once(sig, () => { flushSnapshots().finally(() => process.exit()); });
