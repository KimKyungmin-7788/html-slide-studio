import { execFile } from 'node:child_process';
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { BLOCKS, type Deck, type ExportCheck, type Slide, type Theme } from '../editor/src/deck.ts';
import { deckDir, loadDeck } from './decks.ts';
import { loadSettings } from './settings.ts';

/* 인터넷 없이 index.html을 두 번 눌러 여는 발표 폴더를 만든다.
   화면에 보이는 것만 담는다: 지금 화면 종류의 칸, 쓰인 사진, 테마가 쓰는 글꼴. 가린 이름의 글자는 ○로 바꾼다. */
const ENGINE = path.join(import.meta.dirname, '../engine');
const FILES = ['blocks.js', 'play.js', 'slides.css', 'play.css', 'fonts/OFL.txt'];
const PHOTO = /assets\/[^"'\s)<>\\]+/g;
const HIDDEN = /\{\{([^{}<>"\\]{1,4})\}\}/g;
// 내보낸 폴더 안의 스크립트만 실행하고, 자유 칸에 섞인 코드나 바깥 주소는 막는다
const CSP = "default-src 'none'; script-src 'self' file:; style-src 'self' file: 'unsafe-inline'; img-src 'self' file: data:; font-src 'self' file:; base-uri 'none'; form-action 'none'";

/** 지금 화면 종류에 쓰지 않는 칸(전에 고른 종류의 내용)은 빼고, 가린 글자는 ○로 바꾼다. */
function clean(deck: Deck): Deck {
  const slides = deck.slides.map((s): Slide => {
    if (s.kind === 'free') return { ...s, block: { type: s.block.type, data: {} } };
    const keys = BLOCKS[s.block.type].fields.map((f) => f.key);
    return { ...s, html: null, block: { type: s.block.type, data: Object.fromEntries(Object.entries(s.block.data).filter(([k]) => keys.includes(k))) } };
  });
  return JSON.parse(JSON.stringify({ ...deck, slides }).replace(HIDDEN, (_, x: string) => `{{${'○'.repeat(x.length)}}}`));
}

/** 화면 글자(제목, 칸, 자유 칸의 글자)와 대본 글자 */
const screenText = (s: Slide) => [s.title, JSON.stringify(Object.values(s.block.data)), (s.html ?? '').replace(/<[^>]*>/g, ' ')].join('\n');
const scriptText = (s: Slide) => s.script.map((r) => r.text).join('\n');

async function plan(name: string) {
  const dir = deckDir(name);
  const deck = clean(await loadDeck(name));
  const theme: Theme = JSON.parse(await readFile(path.join(dir, deck.theme), 'utf8'));
  // 테마가 쓰는 글꼴과, 발표자 창이 쓰는 바른돋움만 담는다
  const families = ['학교안심 바른돋움', theme.vars['--font-title'], theme.vars['--font-body']].map((f) => f?.replace(/['"]/g, '').trim());
  const fontCss = (await readFile(path.join(ENGINE, 'fonts.css'), 'utf8')).split('\n').filter((l) => families.some((f) => f && l.includes(`'${f}'`)));
  const fonts = fontCss.map((l) => decodeURIComponent(l.match(/url\('([^']+)'\)/)![1]));
  const photos = new Map<string, number[]>();
  deck.slides.forEach((s, i) => {
    for (const p of JSON.stringify([s.block.data, s.html]).match(PHOTO) ?? []) photos.set(p, [...new Set([...(photos.get(p) ?? []), i + 1])]);
  });
  const copies = [...FILES, ...fonts].map((f) => ({ from: path.join(ENGINE, f), to: path.join('engine', f) }))
    .concat([...photos.keys()].map((p) => ({ from: path.join(dir, p), to: p })));
  const data = `globalThis.HSS_DATA = ${JSON.stringify({ deck, theme }).replaceAll('</', '<\\/')};\n`;
  return { deck, fontCss: fontCss.join('\n') + '\n', copies, data, photos };
}

export async function checkExport(name: string): Promise<ExportCheck> {
  const { deck, copies, data, fontCss, photos } = await plan(name);
  const sizes = await Promise.all(copies.map((c) => stat(c.from).then((s) => s.size, () => 0)));
  const raw = await loadDeck(name); // 이름은 가리기 전 글자로 찾아야 가린 것을 빼고 셀 수 있다
  const names = (await loadSettings()).names.map((n) => n.trim()).filter((n) => n.length > 1);
  const found: ExportCheck['names'] = [];
  raw.slides.forEach((s, i) => {
    const kept = deck.slides[i];
    for (const n of names) {
      const where = [screenText(kept).includes(n) && '화면', scriptText(kept).includes(n) && '대본'].filter(Boolean).join('·');
      if (where) found.push({ no: i + 1, name: n, where });
    }
  });
  if (names.some((n) => deck.title.includes(n))) found.unshift({ no: 0, name: names.find((n) => deck.title.includes(n))!, where: '발표 제목' });
  return {
    size: sizes.reduce((a, b) => a + b, 0) + Buffer.byteLength(data) + Buffer.byteLength(fontCss) + 1024,
    photos: [...photos].map(([p, slides]) => ({ path: p, slides })),
    names: found,
  };
}

const page = (title: string) => `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="content-security-policy" content="${CSP}">
<title>${title.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)}</title>
<link rel="stylesheet" href="engine/fonts.css">
<link rel="stylesheet" href="engine/slides.css">
<link rel="stylesheet" href="engine/play.css">
</head>
<body>
<script src="deck.js"></script>
<script src="engine/blocks.js"></script>
<script src="engine/play.js"></script>
</body>
</html>
`;

const README = `이 폴더를 통째로 옮겨 쓰세요. 인터넷이 없어도 열립니다.

- 발표: index.html을 두 번 눌러 크롬이나 엣지로 엽니다.
- 넘기기: 오른쪽 화살표, 스페이스, 마우스 클릭
- 대본 보기: S / 발표자 창: P / 전체 화면: F
- 글꼴: 학교안심 글꼴(engine/fonts, OFL 라이선스)
`;

/** 다운로드 폴더에 발표 이름으로 만든다. 같은 이름이 있으면 덮어쓰지 않고 번호를 붙인다. */
export async function exportDeck(name: string) {
  const { deck, fontCss, copies, data } = await plan(name);
  const base = process.env.HSS_EXPORT ?? path.join(os.homedir(), 'Downloads');
  await mkdir(base, { recursive: true });
  let out = '';
  for (let n = 1; ; n++) {
    out = path.join(base, n > 1 ? `${name} ${n}` : name);
    try { await mkdir(out); break; } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; }
  }
  await mkdir(path.join(out, 'engine/fonts'), { recursive: true });
  await mkdir(path.join(out, 'assets'));
  for (const c of copies) await copyFile(c.from, path.join(out, c.to));
  await writeFile(path.join(out, 'engine/fonts.css'), fontCss);
  await writeFile(path.join(out, 'deck.js'), data);
  await writeFile(path.join(out, 'index.html'), page(deck.title));
  await writeFile(path.join(out, '읽어 주세요.txt'), README);
  if (!process.env.HSS_EXPORT) execFile(process.platform === 'win32' ? 'explorer' : 'open', [out], () => {}); // 만든 폴더를 열어 보여 준다
  return { folder: out };
}
