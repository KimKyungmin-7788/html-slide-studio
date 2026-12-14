import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newSlide, setBlock, setScript, type Settings, type Theme } from '../editor/src/deck.ts';
import { wordDiff } from '../editor/src/diff.ts';
import { answerSchema, applyAnswer, buildText, photosIn } from '../server/ask.ts';

const photo = { photo1: 'assets/교실.jpg', caption1: '', photo2: '', caption2: '', text: '' };
const flow = setScript(setBlock(newSlide('flow', '순서'), 'flow', { cells: [{ head: '가', text: '1' }, { head: '나', text: '2' }], photo1: 'assets/교실.jpg' }), 2, '원문 대본');
const same = { reply: '', title: '순서', seconds: 60, script: null };

test('대본을 고치라는 요청이 아니면 대본 글자가 그대로 남는다', () => {
  const s = applyAnswer(flow, { ...same, screen: { type: 'flow', data: { cells: [{ head: '가', text: '짧게' }] } } });
  assert.equal(s.steps, 2);
  assert.deepEqual(s.script, [{ step: 1, text: '원문 대본' }]);
  assert.equal(s.id, flow.id);
});

test('빈칸만 다르면 바뀌지 않은 장으로 본다', () => {
  const s = setBlock(newSlide('photo', '사진'), 'photo', { photo1: 'assets/교실.jpg' });
  assert.deepEqual(applyAnswer(s, { ...same, title: '사진', screen: { type: 'photo', data: photo } }), s);
  assert.equal(applyAnswer(s, { ...same, title: '사진', screen: { type: 'photo', data: { ...photo, photo1: '' } } }).block.data.photo1, '');
});

test('이 장에 없는 사진, 넘치는 칸, 위험한 자유 칸은 받지 않는다', () => {
  const free = (html: string) => () => applyAnswer(flow, { ...same, screen: { type: 'free', html } });
  assert.throws(() => applyAnswer(flow, { ...same, screen: { type: 'photo', data: { ...photo, photo1: 'assets/남의사진.jpg' } } }), /없는 사진/);
  assert.throws(() => applyAnswer(flow, { ...same, screen: { type: 'photo', data: { ...photo, photo1: 'https://a.b/c.jpg' } } }), /없는 사진/);
  assert.throws(() => applyAnswer(flow, { ...same, screen: { type: 'flow', data: { cells: [{}, {}, {}, {}] } } }), /개수/);
  for (const h of ['<script>1</script>', '<p onclick="x()">', '<style>p{}</style>', '<img src="https://a.b/c.png">', '<p style="background:url(//a.b/c)">', '<a href="javascript:1">'])
    assert.throws(free(h), /쓸 수 없는 코드/, h);
  assert.throws(free('<img src="assets/x.png">'), /없는 사진/);
  assert.equal(free('<svg xmlns="http://www.w3.org/2000/svg"></svg><img src="assets/교실.jpg"><p data-from="2">끝</p>')().steps, 3);
});

test('AI에 넘기는 글에 켠 규칙과 사진 허용 여부가 들어간다', () => {
  const settings: Settings = { ai: 'codex', rules: [{ text: '켠 규칙', on: true }, { text: '끈 규칙', on: false }], photos: {}, names: ['김민수'] };
  const theme: Theme = { id: 't', name: '테마', vars: {} };
  const text = buildText({ slide: flow, no: 3, step: 1, pick: { label: '둘째 칸', html: '<h3>나</h3>' }, text: '줄여 줘' }, theme, settings, [{ path: 'assets/교실.jpg', kb: 10, shown: false }]);
  for (const t of ['줄여 줘', '3장 2단계(step 1)', '짚은 요소: 둘째 칸', '켠 규칙', '보여 주지 않기로 함']) assert.ok(text.includes(t), t);
  assert.ok(!text.includes('끈 규칙'));
  assert.ok(!text.includes('김민수'), '학생 이름 목록은 AI에 넘기지 않는다');
  assert.deepEqual(photosIn(flow), ['assets/교실.jpg']);
});

test('답의 형식은 모든 칸을 꼭 적게 한다', () => {
  const walk = (n: any): void => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n || typeof n !== 'object') return;
    if (n.type === 'object') { assert.equal(n.additionalProperties, false); assert.deepEqual(n.required, Object.keys(n.properties)); }
    Object.values(n).forEach(walk);
  };
  walk(answerSchema());
});

test('대본이 바뀐 낱말만 표시한다', () => {
  const d = wordDiff('오늘은 아주 좋은 날입니다.', '오늘은 좋은 하루입니다.');
  assert.equal(d.filter(([t]) => t !== 'ins').map(([, s]) => s).join(''), '오늘은 아주 좋은 날입니다.');
  assert.equal(d.filter(([t]) => t !== 'del').map(([, s]) => s).join(''), '오늘은 좋은 하루입니다.');
  assert.ok(d.some(([t, s]) => t === 'del' && s.includes('아주')));
});
