/* 자료 파일에서 글만 꺼낸다. 모두 이 브라우저 안에서 하므로, 사용자가 보고 고치기 전에는 어디에도 보내지 않는다. */

/** 압축 파일(hwpx, docx, pptx)을 푼다. 필요한 파일만 이름으로 읽는다. */
async function openZip(buf: ArrayBuffer) {
  const v = new DataView(buf), utf8 = new TextDecoder();
  let end = buf.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not zip');
  const files = new Map<string, () => Promise<string>>();
  for (let i = 0, at = v.getUint32(end + 16, true); i < v.getUint16(end + 10, true); i++) {
    const method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), nameLen = v.getUint16(at + 28, true), head = v.getUint32(at + 42, true);
    files.set(utf8.decode(new Uint8Array(buf, at + 46, nameLen)), () => {
      const start = head + 30 + v.getUint16(head + 26, true) + v.getUint16(head + 28, true);
      const raw = new Blob([new Uint8Array(buf, start, size)]);
      return method === 0 ? raw.text() : new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    });
    at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return { names: [...files.keys()], read: async (name: string) => (await files.get(name)?.()) ?? '' };
}

const unescape = (s: string) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(lt|gt|quot|apos|amp));/gi, (_, d, h, n) =>
  n ? ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' } as Record<string, string>)[n.toLowerCase()] : String.fromCodePoint(d ? +d : parseInt(h, 16)));

/** 문단(p)마다 줄을 바꾸며 글 칸(t)의 글만 모은다. 세 형식 모두 칸 이름이 같다. */
export function xmlText(xml: string) {
  let out = '', inText = false, at = 0;
  const x = xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>|<w:pPr>[\s\S]*?<\/w:pPr>|<a:fld\b[\s\S]*?<\/a:fld>/g, '');
  for (const m of x.matchAll(/<(\/?)(?:\w+:)?([\w.-]+)[^>]*?(\/?)>/g)) {
    if (inText) out += unescape(x.slice(at, m.index));
    at = m.index + m[0].length;
    const [, close, tag, self] = m;
    if (tag === 't' && !self) inText = !close;
    else if (tag === 'p' && close) out += '\n';
    else if (tag === 'tab' && !close) out += '\t';
    else if ((tag === 'br' || tag === 'lineBreak') && !close) out += '\n';
  }
  return tidy(out);
}
// PDF에는 빈칸 대신 보이지 않는 글자가 들어 있기도 하다
const tidy = (s: string) => s.replace(/\r\n?/g, '\n').replace(/[\0-\x08\x0b-\x1f\x7f\xa0]/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

const byNumber = (a: string, b: string) => parseInt(a.match(/\d+/)![0]) - parseInt(b.match(/\d+/)![0]);

const rels = (xml: string) => new Map([...xml.matchAll(/<Relationship\b[^>]*>/g)].map(([t]) =>
  [t.match(/\bId="([^"]+)"/)![1], { type: t.match(/\bType="([^"]+)"/)![1], target: t.match(/\bTarget="([^"]+)"/)![1].split('/').slice(-2).join('/') }]));

async function pptx(buf: ArrayBuffer) {
  const zip = await openZip(buf), links = rels(await zip.read('ppt/_rels/presentation.xml.rels'));
  // 파일 번호가 아니라 발표에 놓인 차례대로 읽는다
  const order = [...(await zip.read('ppt/presentation.xml')).matchAll(/<p:sldId\b[^>]*\br:id="([^"]+)"/g)].map((m) => links.get(m[1])!.target);
  const out = [];
  for (const [i, target] of order.entries()) {
    const note = [...rels(await zip.read(`ppt/slides/_rels/${target.split('/').pop()}.rels`)).values()].find((r) => r.type.endsWith('/notesSlide'));
    const memo = note ? xmlText(await zip.read(`ppt/${note.target}`)) : '';
    out.push(`[${i + 1}번 슬라이드]\n${xmlText(await zip.read(`ppt/${target}`))}${memo ? `\n(발표자 메모) ${memo}` : ''}`);
  }
  return out.join('\n\n');
}

async function hwpx(buf: ArrayBuffer) {
  const zip = await openZip(buf);
  const parts = zip.names.filter((n) => /^Contents\/section\d+\.xml$/i.test(n)).sort(byNumber);
  return (await Promise.all(parts.map(zip.read))).map(xmlText).join('\n\n');
}

async function pdf(buf: ArrayBuffer) {
  const [lib, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  lib.GlobalWorkerOptions.workerSrc = worker.default;
  const task = lib.getDocument({ data: buf, cMapUrl: `${location.origin}/cmaps/`, cMapPacked: true });
  try {
    const doc = await task.promise, pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      pages.push(items.map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : '') : '')).join(''));
    }
    return tidy(pages.join('\n\n'));
  } finally { await task.destroy(); }
}

function plain(buf: ArrayBuffer) {
  // 예전 메모장 파일은 한글이 다른 방식(EUC-KR)으로 저장되어 있다
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('euc-kr').decode(buf); }
}

const READERS: Record<string, (b: ArrayBuffer) => Promise<string> | string> = {
  txt: plain, md: plain, pdf, pptx, hwpx, docx: async (b) => xmlText(await (await openZip(b)).read('word/document.xml')),
};
export const FILE_TYPES = Object.keys(READERS).map((e) => `.${e}`).join(',');

export async function extractText(file: File): Promise<string> {
  const ext = file.name.split('.').pop()!.toLowerCase();
  if (ext === 'hwp') throw new Error(`${file.name}: 예전 한글 파일(hwp)은 읽지 못합니다. 한글에서 ‘다른 이름으로 저장하기’로 hwpx나 PDF로 저장해 올려 주세요.`);
  const read = READERS[ext];
  if (!read) throw new Error(`${file.name}: 읽을 수 없는 형식입니다. PDF, hwpx, docx, pptx, txt, md와 사진을 올릴 수 있습니다.`);
  const text = await Promise.resolve().then(async () => read(await file.arrayBuffer())).catch((e) => {
    console.error(e);
    throw new Error(`${file.name}: 파일을 열지 못했습니다. 암호가 걸려 있거나 깨진 파일일 수 있습니다.`);
  });
  if (!text.trim()) throw new Error(`${file.name}: 글을 찾지 못했습니다. 스캔한 문서라면 사진으로 올려 주세요.`);
  return text.trim();
}
