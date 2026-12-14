import assert from 'node:assert/strict';
import { test } from 'node:test';
import { letters } from '../editor/src/deck.ts';
import { xmlText } from '../editor/src/extract.ts';
import { planSlides, splitUnits, toPlan } from '../editor/src/plan.ts';
import { applyDraft, applySplit } from '../server/start.ts';

const TEXT = '안녕하십니까. 반갑습니다.\r\n\r\n첫째는 2.5배 이야기입니다! [클릭] "정말요?" 그렇습니다.\n  둘째 이야기…  끝입니다';
const bare = (s: string) => s.replace(/\s/g, '');

test('문장으로 나눠 이어 붙이면 원문과 같다', () => {
  const u = splitUnits(TEXT);
  assert.equal(u.join(''), TEXT.replace(/\r\n/g, '\n'));
  assert.ok(u.includes('[클릭] "정말요?" '));
  assert.ok(u.some((t) => t.includes('2.5배')));
});

test('나눈 대본으로 장을 만들면 글자와 단계가 그대로다', () => {
  const texts = splitUnits(TEXT);
  const units = applySplit(texts, { slides: [
    { title: '인사', steps: [{ from: 1, point: '인사' }] },
    { title: '두 이야기', steps: [{ from: 3, point: '첫째' }, { from: 4, point: '되묻기' }, { from: 6, point: '둘째' }] },
  ] });
  const slides = planSlides(units);
  assert.deepEqual(slides.map((s) => [s.block.type, s.steps, s.title]), [['cover', 1, '인사'], ['list', 3, '두 이야기']]);
  assert.equal(slides.map(letters).join(''), bare(TEXT));
  assert.deepEqual(slides[1].block.data.items, ['되묻기', '둘째']);
  // 경계를 옮겨도 글자는 같다
  const moved = units.map((u, i) => (i === 3 ? { ...u, mark: 'slide' as const } : u));
  assert.equal(toPlan(moved).length, 3);
  assert.equal(planSlides(moved).map(letters).join(''), bare(TEXT));
});

test('차례가 어긋난 번호는 받지 않는다', () => {
  const at = (...froms: number[]) => () => applySplit(['가', '나', '다'], { slides: froms.map((from) => ({ title: '', steps: [{ from, point: '' }] })) });
  assert.throws(at(2), /다시 요청/);
  assert.throws(at(1, 3, 2), /다시 요청/);
  assert.throws(at(1, 4), /다시 요청/);
  assert.throws(at(), /다시 요청/);
});

test('초안은 없는 사진을 빼고 장으로 만든다', () => {
  const step = (say: string) => ({ say, point: '문구' });
  const units = applyDraft({ reply: '', slides: [
    { title: '표지', photo: null, steps: [step('안녕하세요. 시작합니다.')] },
    { title: '사진', photo: 'assets/a.jpg', steps: [step('사진입니다.')] },
    { title: '없는 사진', photo: 'assets/x.jpg', steps: [step('하나.'), step('둘.')] },
  ] }, ['assets/a.jpg']);
  const slides = planSlides(units);
  assert.deepEqual(slides.map((s) => s.block.type), ['cover', 'photo', 'list']);
  assert.equal(slides[1].block.data.photo1, 'assets/a.jpg');
  assert.ok(!JSON.stringify(slides).includes('x.jpg'));
});

test('문서의 글을 문단마다 꺼낸다', () => {
  assert.equal(xmlText('<w:p><w:pPr><w:tabs><w:tab/></w:tabs></w:pPr><w:r><w:t xml:space="preserve">가 &amp; </w:t></w:r><w:r><w:t>나</w:t><w:br/><w:t>다</w:t></w:r></w:p><w:p><w:r><w:delText>지움</w:delText></w:r></w:p>'), '가 & 나\n다');
  assert.equal(xmlText('<hp:p id="1"><hp:run><hp:t>한글<hp:tab width="1"/>문서</hp:t></hp:run></hp:p><hp:tbl><hp:p><hp:t>칸</hp:t></hp:p></hp:tbl>'), '한글\t문서\n칸');
});
