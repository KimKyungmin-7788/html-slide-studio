/* 블록 목록. 발표 엔진과 편집 화면이 함께 읽는다.
   내보낸 발표는 파일로 바로 열려야 하므로 모듈이 아닌 일반 스크립트로 둔다.
   큰 제목은 모두 slide.title 하나를 쓴다. fields는 편집 칸, steps는 단계 수, html은 화면.
   data-from 그 단계부터 보임 / data-at 그 단계에만 보임 / data-on 자리는 있고 그 단계부터 켜짐 / data-count 숫자 올라가기
   data-pick 편집 화면에서 눌러 AI 요청 대상으로 짚을 수 있는 요소의 이름 */
(() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]).replace(/\n/g, '<br>');
  const opt = (cls, s, pick) => (s ? `<p class="${cls}"${pick ? ` data-pick="${pick}"` : ''}>${esc(s)}</p>` : '');

  const rows = (a) => (a ?? []).map((r, i) => [r, i]);
  const photo = (src, caption, pick) => `<figure data-pick="${pick}">${src ? `<img src="${esc(src)}" alt="${esc(caption)}">` : '<div class="b-photo-empty">사진 자리</div>'}
    ${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>`;
  const DOTS = 20; // 한 줄에 그리는 점의 최대 수

  globalThis.HSS_BLOCKS = {
    cover: {
      label: '표지',
      fields: [
        { key: 'subtitle', label: '부제', type: 'line' },
        { key: 'speaker', label: '발표자', type: 'line' },
        { key: 'date', label: '날짜', type: 'line' },
      ],
      steps: () => 1,
      html: (title, d) => `<div class="b-cover"><h1 data-pick="제목">${esc(title)}</h1>${opt('b-cover-sub', d.subtitle, '부제')}
        ${d.speaker || d.date ? `<div class="b-cover-by">${opt('', d.speaker, '발표자')}${opt('', d.date, '날짜')}</div>` : ''}</div>`,
    },
    section: {
      label: '구간 표지',
      fields: [
        { key: 'number', label: '구간 번호', type: 'line' },
        { key: 'lead', label: '한 줄 설명', type: 'line' },
      ],
      steps: () => 1,
      html: (title, d) => `<div class="b-section">${opt('b-section-no', d.number, '구간 번호')}<h1 data-pick="제목">${esc(title)}</h1>${opt('b-section-lead', d.lead, '한 줄 설명')}</div>`,
    },
    statement: {
      label: '큰 문장',
      fields: [
        { key: 'text', label: '큰 문장', type: 'text' },
        { key: 'note', label: '덧붙이는 말 (2단계에 나타남)', type: 'line' },
      ],
      steps: (d) => (d.note ? 2 : 1),
      html: (title, d) => `<div class="b-statement">${opt('b-statement-head', title, '제목')}<p class="b-statement-text" data-pick="큰 문장">${esc(d.text)}</p>
        ${d.note ? `<p class="b-statement-note" data-from="1" data-pick="덧붙이는 말">${esc(d.note)}</p>` : ''}</div>`,
    },
    list: {
      label: '단계별 목록',
      fields: [{ key: 'items', label: '목록 (2단계부터 한 줄씩 나타남)', type: 'list' }],
      steps: (d) => 1 + (d.items?.length ?? 0),
      html: (title, d) => `<div class="b-list"><h2 data-pick="제목">${esc(title)}</h2><ol>${(d.items ?? [])
        .map((t, i) => `<li data-from="${i + 1}" data-pick="${i + 1}번째 줄"><span class="b-list-no">${i + 1}</span><span>${esc(t)}</span></li>`).join('')}</ol></div>`,
    },
    photo: {
      label: '사진+설명',
      fields: [
        { key: 'photo1', label: '사진', type: 'image' },
        { key: 'caption1', label: '사진 설명', type: 'line' },
        { key: 'photo2', label: '둘째 사진 (2단계에 나타남)', type: 'image' },
        { key: 'caption2', label: '둘째 사진 설명', type: 'line' },
        { key: 'text', label: '설명 글', type: 'text' },
      ],
      steps: (d) => (d.photo2 ? 2 : 1),
      html: (title, d) => `<div class="b-photo${d.photo2 ? ' b-photo-two' : ''}${d.text ? '' : ' b-photo-only'}"><h2 data-pick="제목">${esc(title)}</h2>
        <div class="b-photo-body">${photo(d.photo1, d.caption1, '사진')}${d.photo2 ? `<div class="b-photo-second" data-from="1">${photo(d.photo2, d.caption2, '둘째 사진')}</div>` : ''}
        ${opt('b-photo-text', d.text, '설명 글')}</div></div>`,
    },
    flow: {
      label: '세 칸 흐름',
      fields: [{ key: 'cells', label: '칸 (2단계부터 하나씩 켜짐)', type: 'list', max: 3, item: '칸',
        cols: [{ key: 'head', label: '칸 제목' }, { key: 'text', label: '설명' }] }],
      steps: (d) => 1 + (d.cells?.length ?? 0),
      html: (title, d) => `<div class="b-flow"><h2 data-pick="제목">${esc(title)}</h2><div class="b-flow-row">${rows(d.cells)
        .map(([c, i]) => `<div class="b-flow-cell" data-on="${i + 1}" data-pick="${i + 1}번째 칸"><span class="b-flow-no">${i + 1}</span><h3>${esc(c.head)}</h3>${opt('', c.text)}</div>`)
        .join('<svg class="b-flow-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h17M13 5l7 7-7 7"/></svg>')}</div></div>`,
    },
    numbers: {
      label: '숫자 카드',
      fields: [{ key: 'cards', label: '숫자 (2단계부터 하나씩 나타남)', type: 'list', max: 4, item: '숫자',
        cols: [{ key: 'value', label: '숫자' }, { key: 'unit', label: '단위' }, { key: 'label', label: '설명' }] }],
      steps: (d) => 1 + (d.cards?.length ?? 0),
      html: (title, d) => `<div class="b-numbers"><h2 data-pick="제목">${esc(title)}</h2><div class="b-numbers-row">${rows(d.cards)
        .map(([c, i]) => `<div class="b-numbers-card" data-from="${i + 1}" data-pick="${i + 1}번째 숫자"><p class="b-numbers-value"><span data-count="${esc(c.value)}">${esc(c.value)}</span><small>${esc(c.unit)}</small></p>${opt('b-numbers-label', c.label)}</div>`)
        .join('')}</div></div>`,
    },
    survey: {
      label: '설문 카드',
      fields: [
        { key: 'max', label: `만점 또는 전체 인원 (점의 수, ${DOTS}까지)`, type: 'line' },
        { key: 'unit', label: '단위 (점, 명)', type: 'line' },
        { key: 'results', label: '문항 (2단계부터 하나씩 나타남)', type: 'list', max: 5, item: '문항',
          cols: [{ key: 'label', label: '문항' }, { key: 'value', label: '결과' }] },
      ],
      steps: (d) => 1 + (d.results?.length ?? 0),
      html: (title, d) => {
        const max = Math.max(1, Math.min(DOTS, Math.round(+d.max) || 5));
        return `<div class="b-survey"><h2 data-pick="제목">${esc(title)}</h2><div class="b-survey-rows">${rows(d.results).map(([r, i]) => {
          const dots = Array.from({ length: max }, (_, k) => `<i style="--fill:${Math.round(Math.max(0, Math.min(1, (+r.value || 0) - k)) * 100)}%"></i>`).join('');
          return `<div class="b-survey-row" data-from="${i + 1}" data-pick="${i + 1}번째 문항"><p>${esc(r.label)}</p><div class="b-survey-dots${max > 10 ? ' b-survey-many' : ''}">${dots}</div><p class="b-survey-value"><b>${esc(r.value)}</b> / ${max}${esc(d.unit)}</p></div>`;
        }).join('')}</div></div>`;
      },
    },
  };
})();
