import { execFile, spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Deck, Slide } from '../editor/src/deck.ts';

/* 발표 폴더 안의 git에 저장본을 쌓는다. 사용자에게는 '지난 모습'으로만 보인다.
   고치는 동안 저장이 여러 번 일어나므로, 손을 멈추고 3초 뒤에 한 번 남긴다. */
const WAIT = 3000;
const OPTS = ['-c', 'user.name=HTML Slide Studio', '-c', 'user.email=studio@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=', '-c', 'core.autocrlf=false'];
const run = promisify(execFile);
const git = async (dir: string, ...args: string[]) => (await run('git', [...OPTS, ...args], { cwd: dir, maxBuffer: 1 << 28 })).stdout;

const timers = new Map<string, NodeJS.Timeout>();
const queue = new Map<string, Promise<unknown>>();

/** 같은 발표의 git 작업은 한 번에 하나씩 한다. */
function inOrder<T>(dir: string, job: () => Promise<T>): Promise<T> {
  const p = (queue.get(dir) ?? Promise.resolve()).then(job, job);
  queue.set(dir, p.catch(() => {}));
  return p;
}

export function snapshot(dir: string) {
  clearTimeout(timers.get(dir));
  timers.delete(dir);
  return inOrder(dir, async () => {
    // 위쪽 폴더의 저장소를 건드리지 않게 이 폴더에 .git이 있는지 직접 본다
    if (!await hasHistory(dir)) await git(dir, 'init', '-q');
    await git(dir, 'add', '--', 'deck.json', 'theme');
    if (await git(dir, 'status', '--porcelain', '--untracked-files=no')) await git(dir, 'commit', '-q', '-m', '저장본');
  });
}

export const hasHistory = (dir: string) => access(path.join(dir, '.git')).then(() => true, () => false);

export function snapshotSoon(dir: string) {
  clearTimeout(timers.get(dir));
  timers.set(dir, setTimeout(() => snapshot(dir).catch((e) => console.error('저장본을 남기지 못했습니다.', e)), WAIT));
}

export const flushSnapshots = () => Promise.allSettled([...timers.keys()].map(snapshot));

export type Past = { at: number; slide: Slide };

/** 장마다 서로 다른 지난 모습을 최근 것부터 준다. 지금은 없는(지운) 장도 들어 있다. */
export async function slideHistory(dir: string): Promise<Record<string, Past[]>> {
  await snapshot(dir);
  const log = (await git(dir, 'log', '-n', '500', '--format=%H %ct', '--', 'deck.json')).trim().split('\n').map((l) => l.split(' '));
  const decks = await readMany(dir, log.map(([hash]) => `${hash}:deck.json`));
  const past: Record<string, Past[]> = {};
  decks.forEach((deck, i) => {
    for (const slide of deck.slides) {
      const list = (past[slide.id] ??= []);
      const before = list.at(-1);
      // 같은 모습이 이어지면 처음 그 모습이 된 때만 남긴다
      if (before && JSON.stringify(before.slide) === JSON.stringify(slide)) before.at = +log[i][1] * 1000;
      else list.push({ at: +log[i][1] * 1000, slide });
    }
  });
  return past;
}

/** 저장본 여러 개를 git 한 번으로 읽는다. */
function readMany(dir: string, names: string[]): Promise<Deck[]> {
  return new Promise((resolve, reject) => {
    const p = spawn('git', ['cat-file', '--batch'], { cwd: dir });
    const parts: Buffer[] = [];
    p.stdout.on('data', (c) => parts.push(c));
    p.on('error', reject);
    p.on('close', () => {
      const all = Buffer.concat(parts), decks: Deck[] = [];
      try {
        for (let i = 0; i < all.length;) {
          const eol = all.indexOf(10, i), size = +all.toString('utf8', i, eol).split(' ')[2];
          decks.push(JSON.parse(all.toString('utf8', eol + 1, eol + 1 + size)));
          i = eol + size + 2;
        }
        resolve(decks);
      } catch (e) { reject(e); }
    });
    p.stdin.end(names.join('\n') + '\n');
  });
}
