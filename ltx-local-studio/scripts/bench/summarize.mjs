import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { resolvePrivateDir } from './private-dir.mjs';

export function parseRunRecords(text) {
  const records = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    try { records.push(JSON.parse(line)); } catch { throw new Error(`runs.jsonl ${i + 1}번째 줄이 올바른 JSON이 아닙니다`); }
  });
  return records;
}

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function summarize(records) {
  const groups = new Map();
  for (const r of records) {
    const key = JSON.stringify([r.caseId, r.label]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  return [...groups.values()].map((rs) => {
    const ok = rs.filter((r) => r.state === 'success');
    const vram = rs.map((r) => r.peakVramMiB).filter((v) => v != null);
    return {
      caseId: rs[0].caseId,
      label: rs[0].label,
      runs: rs.length,
      successRate: Math.round((ok.length / rs.length) * 100),
      oomCount: rs.filter((r) => r.errorClass === 'oom').length,
      timeoutCount: rs.filter((r) => r.state === 'timeout').length,
      coldMs: ok.find((r) => r.cold)?.wallMs ?? null,
      warmMedianMs: median(ok.filter((r) => !r.cold).map((r) => r.wallMs)),
      peakVramMiB: vram.length ? Math.max(...vram) : null,
    };
  }).sort((a, b) => (a.caseId < b.caseId ? -1 : a.caseId > b.caseId ? 1 : a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
}

const fmt = (v, div) => (v == null ? '-' : (v / div).toFixed(1));

export function toMarkdown(rows, { title }) {
  const lines = [
    `# ${title}`,
    '',
    '| 케이스 | 구분 | 실행 | 성공률(%) | OOM | 시간 초과 | cold(초) | warm 중앙값(초) | 최대 VRAM(GiB) |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map((r) => `| ${r.caseId} | ${r.label} | ${r.runs} | ${r.successRate} | ${r.oomCount} | ${r.timeoutCount} | ${fmt(r.coldMs, 1000)} | ${fmt(r.warmMedianMs, 1000)} | ${fmt(r.peakVramMiB, 1024)} |`),
  ];
  return `${lines.join('\n')}\n`;
}

async function main() {
  const gitRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  try {
    const { values } = parseArgs({ args: process.argv.slice(2), options: { label: { type: 'string' }, title: { type: 'string' }, out: { type: 'string' } } });
    if (!values.title || !values.out) throw new Error('--title과 --out이 필요합니다');
    const file = path.join(resolvePrivateDir(process.env, gitRoot), 'results', 'runs.jsonl');
    let text;
    try { text = await readFile(file, 'utf8'); } catch (err) {
      if (err.code === 'ENOENT') throw new Error(`runs.jsonl이 없습니다: ${file}`);
      throw err;
    }
    const records = parseRunRecords(text);
    const rows = summarize(values.label ? records.filter((r) => r.label === values.label) : records);
    const out = path.resolve(values.out);
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, toMarkdown(rows, { title: values.title }));
    console.log(out);
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
