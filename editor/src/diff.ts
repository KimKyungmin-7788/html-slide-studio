/** 낱말 단위로 무엇이 빠지고 들어갔는지 찾는다. */
export function wordDiff(a: string, b: string): ['same' | 'del' | 'ins', string][] {
  const x = a.match(/\s+|\S+/g) ?? [], y = b.match(/\s+|\S+/g) ?? [];
  // n[i][j]: x의 i번째, y의 j번째부터 끝까지 똑같이 이어지는 낱말 수
  const n = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) n[i][j] = x[i] === y[j] ? n[i + 1][j + 1] + 1 : Math.max(n[i + 1][j], n[i][j + 1]);
  const out: ['same' | 'del' | 'ins', string][] = [];
  const put = (t: 'same' | 'del' | 'ins', s: string) => { if (out.at(-1)?.[0] === t) out.at(-1)![1] += s; else out.push([t, s]); };
  for (let i = 0, j = 0; i < x.length || j < y.length;) {
    if (i < x.length && j < y.length && x[i] === y[j]) { put('same', x[i++]); j++; }
    else if (i < x.length && (j === y.length || n[i + 1][j] >= n[i][j + 1])) put('del', x[i++]);
    else put('ins', y[j++]);
  }
  return out;
}
