import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Settings } from '../editor/src/deck.ts';
import { root, UserError } from './decks.ts';

/* 프로그램 설정과 AI에 넘긴 기록은 발표들 옆의 .studio 폴더에 둔다. 로그인 정보는 다루지 않는다. */
export const studioDir = () => path.join(root(), '.studio');
const file = () => path.join(studioDir(), 'settings.json');

const DEFAULTS: Settings = {
  ai: null,
  rules: [
    '제목은 비유나 다짐 없이 담담한 명사구로 쓴다.',
    '대본에서 아직 소개하지 않은 용어를 화면에 먼저 쓰지 않는다.',
    '그 단계에서 하는 말과 화면의 큰 글씨가 같은 내용이 되게 한다.',
    '클릭 한 번에 동작 하나만 일어나게 한다.',
    '움직임은 아껴 쓰고, 필요 없는 단계는 나누지 않는다.',
    '학생의 이름이나 학생을 알아볼 수 있는 내용을 새로 넣지 않는다.',
    '이모지와 별·하트 같은 그림 기호 문자를 쓰지 않는다.',
  ].map((text) => ({ text, on: true })),
  photos: {},
  names: [],
};

export async function loadSettings(): Promise<Settings> {
  const saved = await readFile(file(), 'utf8').catch((e) => { if (e.code === 'ENOENT') return '{}'; throw e; });
  return { ...DEFAULTS, ...JSON.parse(saved) };
}

/** 보낸 항목만 바꾼다. 사진 허용은 그 사진 것만 바꾼다. */
export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const old = await loadSettings();
  const next: Settings = {
    ai: patch.ai === undefined ? old.ai : patch.ai,
    rules: patch.rules ?? old.rules,
    photos: { ...old.photos, ...patch.photos },
    names: patch.names ?? old.names,
  };
  if (![null, 'codex', 'claude'].includes(next.ai) || !Array.isArray(next.rules) || next.rules.some((r) => typeof r?.text !== 'string')
    || !Array.isArray(next.names) || next.names.some((n) => typeof n !== 'string'))
    throw new UserError(400, '설정이 올바르지 않아 저장하지 않았습니다.');
  await mkdir(studioDir(), { recursive: true });
  await writeFile(file() + '.tmp', JSON.stringify(next, null, 2) + '\n');
  await rename(file() + '.tmp', file());
  return next;
}
