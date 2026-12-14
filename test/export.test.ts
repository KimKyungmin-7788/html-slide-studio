import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const tmp = await mkdtemp(path.join(os.tmpdir(), 'hss-export-test-'));
process.env.HSS_ROOT = path.join(tmp, 'root');
process.env.HSS_EXPORT = path.join(tmp, 'out');
const { createDeck, deckDir, loadDeck, saveDeck } = await import('../server/decks.ts');
const { checkExport, exportDeck } = await import('../server/export.ts');
const { saveSettings } = await import('../server/settings.ts');
const { toTheme } = await import('../server/themes.ts');
const { hideName, newSlide, setBlock, setFree } = await import('../editor/src/deck.ts');

test('내보낸 폴더에는 보이는 것만 들어간다', async () => {
  await createDeck('수업 발표', '2-document');
  const dir = deckDir('수업 발표');
  for (const f of ['교실.jpg', '교실-흐림.jpg', '예전.jpg']) await writeFile(path.join(dir, 'assets', f), 'x');
  const deck = await loadDeck('수업 발표');
  // 사진 장: 흐린 사진만 쓰고, 목록이었던 때의 글(학생 이름)이 남아 있다
  const photo = setBlock(newSlide('list', '활동 모습'), 'photo', { items: ['박지훈 발표'], photo1: 'assets/교실-흐림.jpg', caption1: `${hideName('김민수')} 학생` });
  const free = setFree(newSlide('list', '자유'), '<h2>흐름</h2><img src="assets/교실-흐림.jpg"><p data-from="1">이서연 이야기</p>');
  await saveDeck('수업 발표', { ...deck, slides: [...deck.slides, photo, free] });
  await saveSettings({ names: ['김민수', '이서연', '박지훈'] });

  const check = await checkExport('수업 발표');
  assert.deepEqual(check.photos, [{ path: 'assets/교실-흐림.jpg', slides: [2, 3] }]);
  assert.deepEqual(check.names, [{ no: 3, name: '이서연', where: '화면' }], '가린 이름과 지금 안 보이는 칸의 이름은 세지 않는다');

  const { folder } = await exportDeck('수업 발표');
  assert.deepEqual(await readdir(path.join(folder, 'assets')), ['교실-흐림.jpg']);
  const fonts = await readdir(path.join(folder, 'engine/fonts'));
  assert.deepEqual(fonts.sort(), ['HakgyoansimBareonbatangB.otf', 'HakgyoansimBareondotumB.otf', 'HakgyoansimBareondotumR.otf', 'OFL.txt']);
  const data = await readFile(path.join(folder, 'deck.js'), 'utf8');
  assert.ok(data.includes('김{{○}}수') && !data.includes('김민수') && !data.includes('박지훈'));
  const html = await readFile(path.join(folder, 'index.html'), 'utf8');
  assert.ok(html.includes('content-security-policy') && html.includes('src="deck.js"'));
  assert.ok((await exportDeck('수업 발표')).folder.endsWith('수업 발표 2'), '같은 이름이 있으면 번호를 붙인다');
});

test('캡처로 만든 테마는 읽기 어려운 글자색을 바꾼다', () => {
  const t = toTheme({ name: '연한 노랑', bg: '#FFF8D0', ink: '#FFF0A0', inkSoft: '#888888', accent: '#202060', accentInk: '#222244', line: '#E0D8A0', card: '#FFFFFF',
    titleFont: '학교안심 바른바탕', bodyFont: '학교안심 바른돋움', radius: 99, shadow: false }, 'my-1');
  assert.equal(t.vars['--ink'], '#111111');
  assert.equal(t.vars['--accent-ink'], '#FFFFFF');
  assert.equal(t.vars['--ink-soft'], '#111111', '안 읽히는 흐린 글자는 본문 글자색으로');
  assert.equal(t.vars['--radius'], '32px');
  assert.equal(t.vars['--weight-title'], '700');
  assert.throws(() => toTheme({ ...t, bg: 'red', ink: '#000000', inkSoft: '#000000', accent: '#000000', accentInk: '#ffffff', line: '#000000', card: '#ffffff',
    name: 'x', titleFont: '학교안심 바른바탕', bodyFont: '학교안심 바른돋움', radius: 0, shadow: false }, 'my-2'));
});
