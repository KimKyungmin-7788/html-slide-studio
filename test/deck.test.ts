import assert from 'node:assert/strict';
import { mkdtemp, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { newSlide, removeListItem, setBlock, setFree, setScript } from '../editor/src/deck.ts';
import { addImage, createDeck, deckDir, listDecks, listThemes, loadDeck, loadHistory, saveDeck, setTheme } from '../server/decks.ts';
import { flushSnapshots } from '../server/history.ts';

const listSlide = () => {
  let s = setBlock(newSlide('list', '제목'), 'list', { items: ['가', '나', '다'] });
  for (const k of [0, 1, 2, 3]) s = setScript(s, k, `대본${k}`);
  return s;
};

test('목록 줄 수에 단계 수를 맞춘다', () => assert.equal(listSlide().steps, 4));

test('목록 가운데 줄을 지우면 대본은 앞 단계에 붙고 뒤는 당겨진다', () => {
  const s = removeListItem(listSlide(), 'items', 1);
  assert.deepEqual(s.block.data.items, ['가', '다']);
  assert.deepEqual(s.script, [{ step: 0, text: '대본0' }, { step: 1, text: '대본1\n대본2' }, { step: 2, text: '대본3' }]);
});

test('화면 종류를 바꿔 단계가 줄어도 대본과 내용이 남는다', () => {
  const before = listSlide();
  const s = setBlock(before, 'cover', before.block.data);
  assert.deepEqual(s.script, [{ step: 0, text: '대본0\n대본1\n대본2\n대본3' }]);
  assert.deepEqual(setBlock(s, 'list', s.block.data).block.data.items, ['가', '나', '다']);
});

process.env.HSS_ROOT = path.join(await mkdtemp(path.join(os.tmpdir(), 'hss-')), '발표들');
after(flushSnapshots);

test('발표를 만들고 저장하고 다시 읽는다', async () => {
  assert.deepEqual(await listDecks(), []);
  await createDeck('연수 발표', '1-teal');
  const deck = await loadDeck('연수 발표');
  deck.slides.push(listSlide());
  await saveDeck('연수 발표', deck);
  assert.deepEqual(await loadDeck('연수 발표'), deck);
  assert.deepEqual((await listDecks()).map((d) => d.name), ['연수 발표']);
  assert.deepEqual((await readdir(deckDir('연수 발표'))).sort(), ['.git', 'assets', 'deck.json', 'theme']);
  await assert.rejects(createDeck('연수 발표', '1-teal'), /이미 있습니다/);
  await assert.rejects(saveDeck('연수 발표', { slides: [] } as never), /저장하지 않았습니다/);
});

test('폴더 밖으로 나가는 이름은 받지 않는다', () => {
  for (const n of ['../x', '..', '', ' 앞', 'a/b', 'a\\b', '.git', undefined]) assert.throws(() => deckDir(n));
});

test('자유 칸의 단계 수는 HTML에서 센다', () => {
  assert.equal(setFree(newSlide('cover', ''), '<p data-from="1">가</p><p data-at="0,3">나</p>').steps, 4);
  assert.equal(setFree(newSlide('cover', ''), '<p>가</p>').steps, 1);
});

test('한 장을 세 번 고친 뒤 첫 모습을 찾고, 지운 장도 남아 있다', async () => {
  await createDeck('기록', '1-teal');
  const deck = await loadDeck('기록');
  const extra = newSlide('list', '지울 장');
  deck.slides.push(extra);
  await saveDeck('기록', deck);
  await loadHistory('기록');
  for (const title of ['하나', '둘', '셋']) {
    deck.slides = [{ ...deck.slides[0], title }];
    await saveDeck('기록', deck);
    await loadHistory('기록');
  }
  const past = await loadHistory('기록');
  assert.deepEqual(past[deck.slides[0].id].map((p) => p.slide.title), ['셋', '둘', '하나', '기록']);
  assert.deepEqual(past[extra.id].map((p) => p.slide), [extra]);
});

test('테마를 바꾸고, 없는 테마는 거절한다', async () => {
  await createDeck('테마', '1-teal');
  for (const t of await listThemes()) assert.deepEqual(await setTheme('테마', t.id), t);
  await assert.rejects(setTheme('테마', '../x'), /없는 테마/);
  await assert.rejects(createDeck('테마2', undefined), /없는 테마/);
});

test('사진은 덮어쓰지 않고 폴더 밖에 쓰지 않는다', async () => {
  await createDeck('사진', '1-teal');
  const add = (n: string, t = 'image/png') => addImage('사진', n, t, Buffer.from('x'));
  assert.deepEqual([await add('교실 1.png'), await add('교실 1.png'), await add('../../밖.png')].map((r) => r.path),
    ['assets/교실-1.png', 'assets/교실-1-2.png', 'assets/밖.png']);
  await assert.rejects(add('a.svg', 'image/svg+xml'), /PNG/);
});
