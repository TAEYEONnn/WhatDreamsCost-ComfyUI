import path from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

export const WEIGHTS = { visual: 25, consistency: 25, adherence: 20, motion: 20, defects: 10 };
const HEADER = 'file,kind,visual,consistency,adherence,motion,defects,notes';
const FIELDS = ['visual', 'consistency', 'adherence', 'motion', 'defects'];

export function weightedScore(scores, kind) {
  if (kind !== 'image' && kind !== 'video') throw new Error(`kind는 image 또는 video여야 합니다: ${kind}`);
  const fields = kind === 'video' ? FIELDS : FIELDS.filter((f) => f !== 'motion');
  let sum = 0;
  for (const f of fields) {
    const v = scores?.[f];
    if (!Number.isInteger(v) || v < 1 || v > 5) throw new Error(`${f} 점수는 1~5 정수여야 합니다: ${v}`);
    sum += WEIGHTS[f] * v;
  }
  // 곱한 뒤 나눠야 88.75처럼 딱 떨어진다
  return kind === 'video' ? sum / 5 : (sum * 100) / 400;
}

// shortcut: a notes cell containing a line break is not supported (rows are split on line breaks), upgrade to a real CSV parser if scorers need multi-line notes.
export function parseScoreSheet(csvText) {
  const lines = csvText.replace(/^﻿/, '').split(/\r?\n/);
  if (lines[0] !== HEADER) throw new Error(`채점표 첫 줄이 올바르지 않습니다. 기대: ${HEADER}`);
  const rows = [];
  lines.forEach((line, i) => {
    if (i === 0 || !line.trim()) return;
    const cells = [];
    let rest = line;
    for (let c = 0; c < 7; c++) {
      const at = rest.indexOf(',');
      if (at < 0) throw new Error(`채점표 ${i + 1}번째 줄의 칸이 부족합니다`);
      cells.push(rest.slice(0, at));
      rest = rest.slice(at + 1);
    }
    const [file, kind, ...nums] = cells;
    const scores = Object.fromEntries(FIELDS.map((f, j) => [f, nums[j] === '' ? undefined : Number(nums[j])]));
    rows.push({ file, kind, scores });
  });
  return rows;
}

export function aggregateScores(rows, key) {
  const groupOf = new Map(key.map((k) => [k.blindName, k.group]));
  const byGroup = new Map();
  for (const row of rows) {
    if (!groupOf.has(row.file)) throw new Error(`대응표에 없는 파일입니다: ${row.file}`);
    let s;
    try { s = weightedScore(row.scores, row.kind); } catch (err) { throw new Error(`${row.file}: ${err.message}`); }
    const g = groupOf.get(row.file);
    if (!byGroup.has(g)) byGroup.set(g, []);
    byGroup.get(g).push(s);
  }
  return [...byGroup.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).map((group) => {
    const xs = byGroup.get(group);
    const mean = Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100;
    return { group, n: xs.length, mean, preview: mean >= 70, production: mean >= 85 };
  });
}

export function toMarkdown(rows) {
  const flag = (b) => (b ? '통과' : '미달');
  return [
    '# 블라인드 채점 결과',
    '',
    '가중치: visual 25, consistency 25, adherence 20, motion 20, defects 10 (이미지는 motion을 빼고 100점으로 환산). 통과 기준: Preview 70점, Production 85점.',
    '',
    '| 그룹 | 채점 수 | 평균 | Preview(70) | Production(85) |',
    '| --- | --- | --- | --- | --- |',
    ...rows.map((r) => `| ${r.group} | ${r.n} | ${r.mean.toFixed(2)} | ${flag(r.preview)} | ${flag(r.production)} |`),
  ].join('\n') + '\n';
}

async function main() {
  try {
    const { values } = parseArgs({ args: process.argv.slice(2), options: { sheet: { type: 'string' }, key: { type: 'string' }, out: { type: 'string' } } });
    if (!values.sheet || !values.key || !values.out) throw new Error('--sheet, --key, --out이 필요합니다');
    const rows = parseScoreSheet(await readFile(path.resolve(values.sheet), 'utf8'));
    const key = JSON.parse(await readFile(path.resolve(values.key), 'utf8'));
    const out = path.resolve(values.out);
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, toMarkdown(aggregateScores(rows, key)));
    console.log(out);
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
