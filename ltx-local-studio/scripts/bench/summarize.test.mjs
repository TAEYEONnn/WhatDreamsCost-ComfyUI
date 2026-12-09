import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarize, toMarkdown } from './summarize.mjs';

const rec = (o) => ({ caseId: 'c', label: 'quality', seed: 1001, run: 1, cold: false, state: 'success', wallMs: 1000, peakVramMiB: 6000, errorClass: null, outputs: [], ...o });

test('success rate, OOM and timeout counts', () => {
  const recs = [...Array(8)].map(() => rec({})).concat([rec({ state: 'error', errorClass: 'oom' }), rec({ state: 'timeout' })]);
  const [row] = summarize(recs);
  assert.deepEqual([row.runs, row.successRate, row.oomCount, row.timeoutCount], [10, 80, 1, 1]);
});
test('cold time and warm median', () => {
  const [row] = summarize([rec({ cold: true, wallMs: 30000 }), rec({ wallMs: 10000 }), rec({ wallMs: 30000 }), rec({ wallMs: 20000 })]);
  assert.equal(row.coldMs, 30000);
  assert.equal(row.warmMedianMs, 20000);
});
test('even warm count uses the mean of the middle two', () => {
  assert.equal(summarize([rec({ wallMs: 10000 }), rec({ wallMs: 20000 })])[0].warmMedianMs, 15000);
});
test('peak VRAM is the max of known values', () => {
  assert.equal(summarize([rec({ peakVramMiB: 6000 }), rec({ peakVramMiB: null }), rec({ peakVramMiB: 7000 })])[0].peakVramMiB, 7000);
});
test('markdown has no file names', () => {
  const md = toMarkdown(summarize([rec({ outputs: ['c/1001-r1-9-0.png'] })]), { title: 't' });
  assert.ok(!md.includes('.png'));
  assert.match(md, /\| c \| quality \|/);
});
test('rows are sorted by caseId then label', () => {
  const rows = summarize([rec({ caseId: 'b' }), rec({ caseId: 'a', label: 'z' }), rec({ caseId: 'a', label: 'y' })]);
  assert.deepEqual(rows.map((r) => `${r.caseId}/${r.label}`), ['a/y', 'a/z', 'b/quality']);
});
test('markdown formats units and renders null as a dash', () => {
  const md = toMarkdown(summarize([rec({ state: 'error', errorClass: 'other', peakVramMiB: null }), rec({ cold: true, wallMs: 1500, peakVramMiB: 2048 })]), { title: 'T' });
  assert.ok(md.startsWith('# T\n\n| 케이스 | 구분 | 실행 | 성공률(%) | OOM | 시간 초과 | cold(초) | warm 중앙값(초) | 최대 VRAM(GiB) |\n'));
  assert.match(md, /\| c \| quality \| 2 \| 50 \| 0 \| 0 \| 1\.5 \| - \| 2\.0 \|/);
});
