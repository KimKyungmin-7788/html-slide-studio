import { execFile, spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { AiId, AiInfo } from '../editor/src/deck.ts';
import { UserError } from './decks.ts';

/* 사용자의 Codex·Claude Code를 부른다. 빈 폴더에서 도구를 모두 끄고 실행하므로,
   AI는 여기서 글로 적어 준 것과 허용한 사진만 본다. 파일을 읽거나 고치지 못한다. */
const LABEL: Record<AiId, string> = { codex: 'Codex', claude: 'Claude Code' };
const LOGIN: Record<AiId, string[]> = { codex: ['login', 'status'], claude: ['auth', 'status'] };
const LIMIT = 5 * 60_000;
const run = promisify(execFile);

/** 윈도우에서 npm으로 설치한 도구는 .cmd 파일이라 그대로 실행할 수 없다. 그 안에 적힌 .js 파일을 이 Node로 실행한다. */
export async function command(name: string): Promise<[string, string[]]> {
  if (process.platform !== 'win32') return [name, []];
  const found = (await run('where.exe', [name]).catch(() => ({ stdout: '' }))).stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const exe = found.find((f) => /\.exe$/i.test(f));
  if (exe) return [exe, []];
  const cmd = found.find((f) => /\.cmd$/i.test(f));
  const js = cmd && (await readFile(cmd, 'utf8').catch(() => '')).match(/"%~?dp0%?\\([^"]+\.js)"/i);
  return js ? [process.execPath, [path.join(path.dirname(cmd), js[1])]] : [name, []];
}
const runCmd = async (name: string, args: string[], opts: { timeout: number }) => {
  const [file, pre] = await command(name);
  return run(file, [...pre, ...args], opts);
};

export const findAis = (): Promise<AiInfo[]> => Promise.all((Object.keys(LABEL) as AiId[]).map(async (id) => {
  const opts = { timeout: 15_000 };
  const version = await runCmd(id, ['--version'], opts).then((r) => r.stdout.match(/\d+(\.\d+)+/)?.[0] ?? '', () => null);
  const login = version !== null && await runCmd(id, LOGIN[id], opts).then(() => true, () => false);
  return { id, label: LABEL[id], version, login };
}));

// Codex에는 도구를 한 번에 끄는 옵션이 없다. 버전마다 이름이 달라서 있는 것만 끈다(없는 이름을 주면 실행되지 않는다).
const CODEX_OFF = ['shell_tool', 'unified_exec', 'view_image', 'image_generation', 'apps', 'plugins', 'remote_plugin', 'browser_use', 'browser_use_external',
  'browser_use_full_cdp_access', 'in_app_browser', 'computer_use', 'tool_suggest', 'multi_agent', 'goals', 'sleep_tool', 'skill_mcp_dependency_install', 'hooks', 'shell_snapshot'];

type Ask = { system: string; text: string; images: { file: string; type: string }[]; schema: object; signal: AbortSignal };

export async function askAi(id: AiId, { system, text, images, schema, signal }: Ask): Promise<unknown> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'hss-ai-'));
  try {
    const empty = path.join(dir, 'empty'), schemaFile = path.join(dir, 'schema.json'), out = path.join(dir, 'out.json');
    await mkdir(empty);
    if (id === 'codex') {
      await writeFile(schemaFile, JSON.stringify(schema));
      const known = (await runCmd('codex', ['features', 'list'], { timeout: 15_000 })).stdout.split('\n').map((l) => l.split(/\s/)[0]);
      await exec(id, [
        'exec', ...images.map((i) => `--image=${i.file}`), '--ephemeral', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules',
        '-s', 'read-only', ...CODEX_OFF.filter((f) => known.includes(f)).flatMap((f) => ['--disable', f]), '-c', 'web_search="disabled"',
        '--output-schema', schemaFile, '-o', out, '-C', empty, '-',
      ], empty, `${system}\n\n${text}`, signal);
      return JSON.parse(await readFile(out, 'utf8'));
    }
    const content = await Promise.all(images.map(async (i) => ({
      type: 'image', source: { type: 'base64', media_type: i.type, data: (await readFile(i.file)).toString('base64') },
    })));
    const lines = await exec(id, [
      '-p', '--safe-mode', '--tools', '', '--strict-mcp-config', '--no-session-persistence', '--input-format', 'stream-json',
      '--output-format', 'stream-json', '--verbose', '--json-schema', JSON.stringify(schema), '--system-prompt', system,
    ], empty, JSON.stringify({ type: 'user', message: { role: 'user', content: [...content, { type: 'text', text }] } }) + '\n', signal);
    const last = JSON.parse(lines.trim().split('\n').at(-1)!);
    if (last.is_error || !last.structured_output) throw explain(id, String(last.result ?? last.subtype));
    return last.structured_output;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT' && (e as NodeJS.ErrnoException).syscall?.startsWith('spawn')) throw new UserError(502, `${LABEL[id]}를 찾지 못했습니다. 설치되어 있는지 확인해 주세요.`);
    if (e instanceof SyntaxError) throw new UserError(502, `${LABEL[id]}의 답을 읽지 못했습니다. 다시 요청해 주세요.`);
    throw e;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function exec(id: AiId, args: string[], cwd: string, input: string, signal: AbortSignal): Promise<string> {
  const [file, pre] = await command(id);
  return new Promise((resolve, reject) => {
    const stop = AbortSignal.any([signal, AbortSignal.timeout(LIMIT)]);
    const p = spawn(file, [...pre, ...args], { cwd, signal: stop, windowsHide: true });
    let out = '', err = '';
    p.stdout.setEncoding('utf8').on('data', (c) => { out += c; });
    p.stderr.setEncoding('utf8').on('data', (c) => { err += c; });
    p.stdin.on('error', () => {}); // 먼저 끝난 프로그램에 쓰는 경우. 이유는 아래 close에서 알린다
    p.on('error', (e: NodeJS.ErrnoException) => reject(
      signal.aborted ? new UserError(499, '요청을 그만두었습니다.')
      : stop.aborted ? new UserError(504, `${LABEL[id]}가 5분 안에 답하지 않았습니다. 다시 요청해 주세요.`) : e));
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(explain(id, `${err}\n${out}`))));
    p.stdin.end(input);
  });
}

/** 영어 오류를 쉬운 말로 바꾼다. 원래 글은 서버 기록에 남긴다. */
function explain(id: AiId, text: string) {
  console.error(`${LABEL[id]} 오류:`, text.slice(-2000));
  if (/log ?in|logged|unauthorized|401|authenticat/i.test(text)) return new UserError(502, `${LABEL[id]}에 로그인되어 있지 않습니다. ${LABEL[id]}를 열어 로그인한 뒤 다시 요청해 주세요.`);
  if (/limit|quota|429|credit/i.test(text)) return new UserError(502, `${LABEL[id]}의 사용량 한도에 걸렸습니다. 잠시 뒤 다시 요청하거나 다른 AI를 골라 주세요.`);
  if (/newer version|update/i.test(text)) return new UserError(502, `${LABEL[id]}의 버전이 낮아 답하지 못했습니다. ${LABEL[id]}를 업데이트해 주세요.`);
  return new UserError(502, `${LABEL[id]}가 답하지 못했습니다. 다시 요청해 주세요.`);
}
