import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { ComfyConnectionError, ComfyPromptError } from './comfy-client.mjs';
import { classifyError, expandPlaceholders, loadCases, runCase, validateCase } from './run-cases.mjs';

const wfText = JSON.stringify({ 6: { inputs: { text: 'a' } }, 3: { inputs: { seed: 0 } }, 9: { inputs: { filename_prefix: 'x' } } });
const caseDef = { id: 'image.x', group: 'image.k', kind: 'image', workflow: '{repo}/w.json', seedBinding: '3:seed', set: { '6:text': 'hi' }, uploads: {}, timeoutMinutes: 1 };
const fakeDeps = (over = {}) => {
  const calls = { submit: 0, free: 0, interrupt: 0, records: [] };
  const deps = {
    comfy: {
      submitPrompt: async () => { calls.submit++; return { promptId: 'p' }; },
      waitForPrompt: async () => ({ state: 'success', outputs: [{ nodeId: '9', filename: 'a.png', subfolder: '', type: 'output', kind: 'image' }] }),
      uploadInput: async () => 'bench/u.png', downloadOutput: async () => {},
      freeMemory: async () => { calls.free++; }, interrupt: async () => { calls.interrupt++; }, ...over },
    startVramSampler: () => ({ stop: async () => 5000 }), now: () => 0,
    readFileImpl: async () => wfText, appendRecord: async (r) => { calls.records.push(r); },
  };
  return { deps, calls };
};
const opts = { label: 'quality', baseUrl: 'http://127.0.0.1:8188', repoDir: '/r', privateDir: '/p' };

test('classifyError detects OOM', () => {
  assert.equal(classifyError('torch.OutOfMemoryError: Allocation on device'), 'oom');
  assert.equal(classifyError('CUDA out of memory'), 'oom');
  assert.equal(classifyError('Prompt outputs failed validation'), 'other');
});
test('expandPlaceholders replaces repo and private', () => {
  assert.equal(expandPlaceholders('{private}/reference/a.png', { repoDir: '/r', privateDir: '/p' }), path.join('/p', 'reference', 'a.png'));
});
test('runCase writes one record per seed and run, cold first', async () => {
  const { deps, calls } = fakeDeps();
  const recs = await runCase(caseDef, { ...opts, seeds: [1001, 2002], runs: 2, cold: true }, deps);
  assert.equal(recs.length, 4);
  assert.deepEqual(recs.map((r) => r.cold), [true, false, false, false]);
  assert.equal(calls.free, 1);
  assert.equal(recs[0].peakVramMiB, 5000);
  assert.deepEqual(recs[0].outputs, ['image.x/1001-r1-9-0.png']);
  assert.equal(recs[0].label, 'quality');
});
test('runCase records timeout and interrupts', async () => {
  const { deps, calls } = fakeDeps({ waitForPrompt: async () => ({ state: 'timeout', outputs: [] }) });
  const [rec] = await runCase(caseDef, { ...opts, seeds: [1001] }, deps);
  assert.equal(rec.state, 'timeout');
  assert.equal(calls.interrupt, 1);
});
test('runCase records an OOM error and keeps going', async () => {
  const { deps } = fakeDeps({ waitForPrompt: async () => ({ state: 'error', errorMessage: 'Allocation on device', outputs: [] }) });
  const recs = await runCase(caseDef, { ...opts, seeds: [1001, 2002] }, deps);
  assert.deepEqual(recs.map((r) => r.errorClass), ['oom', 'oom']);
});
test('runCase stops before submitting when a binding is missing', async () => {
  const { deps, calls } = fakeDeps();
  await assert.rejects(runCase({ ...caseDef, set: { '99:text': 'x' } }, { ...opts, seeds: [1001] }, deps));
  assert.equal(calls.submit, 0);
});
test('validateCase skips uploads produced by earlier cases but checks others', async () => {
  const base = { repoDir: '/r', privateDir: '/p', readFileImpl: async () => JSON.stringify({ 6: { inputs: { text: 'a' } }, 3: { inputs: { seed: 0 } }, 78: { inputs: { image: 'x.png' } } }), existsImpl: async (p) => p.endsWith('w.json') };
  assert.deepEqual(await validateCase({ ...caseDef, uploads: { '78:image': '{private}/results/a/1001-r1-9-0.png' } }, base), []);
  const problems = await validateCase({ ...caseDef, uploads: { '78:image': '{private}/reference/missing.png' } }, base);
  assert.match(problems[0], /업로드 파일이 없습니다/);
});

// Added beyond the brief.
test('expandPlaceholders replaces {repo} and leaves plain paths alone', () => {
  assert.equal(expandPlaceholders('{repo}/apps/w.json', { repoDir: '/r', privateDir: '/p' }), path.join('/r', 'apps', 'w.json'));
  assert.equal(expandPlaceholders('/abs/x.png', { repoDir: '/r', privateDir: '/p' }), path.normalize('/abs/x.png'));
});
test('loadCases requires version 1', async () => {
  const f = path.join(await mkdtemp(path.join(tmpdir(), 'cases-')), 'c.json');
  await writeFile(f, JSON.stringify({ version: 2, cases: [] }));
  await assert.rejects(loadCases(f), /version/);
  await writeFile(f, JSON.stringify({ version: 1, cases: [{ id: 'a' }] }));
  assert.equal((await loadCases(f)).length, 1);
});
test('runCase uploads once and applies seed, upload and set values per execution', async () => {
  const sent = []; let uploads = 0;
  const { deps } = fakeDeps({ uploadInput: async () => { uploads++; return 'bench/u.png'; }, submitPrompt: async (_u, wf) => { sent.push(wf); return { promptId: 'p' }; } });
  deps.readFileImpl = async () => JSON.stringify({ 6: { inputs: { text: 'a' } }, 3: { inputs: { seed: 0 } }, 78: { inputs: { image: 'x.png' } } });
  await runCase({ ...caseDef, uploads: { '78:image': '{private}/results/a/b.png' } }, { ...opts, seeds: [1, 2] }, deps);
  assert.equal(uploads, 1);
  assert.deepEqual(sent.map((w) => [w[3].inputs.seed, w[78].inputs.image, w[6].inputs.text]), [[1, 'bench/u.png', 'hi'], [2, 'bench/u.png', 'hi']]);
});
test('validateCase reports a missing timeoutMinutes', async () => {
  const base = { repoDir: '/r', privateDir: '/p', readFileImpl: async () => wfText, existsImpl: async () => true };
  assert.match((await validateCase({ ...caseDef, timeoutMinutes: undefined }, base)).join('\n'), /timeoutMinutes/);
});

// Fix round 1: failures after submit must not lose records.
test('a rejected submit is recorded as an error and the next seed still runs', async () => {
  let n = 0;
  const { deps, calls } = fakeDeps({ submitPrompt: async () => { if (n++ === 0) throw new ComfyPromptError(400, 'Prompt outputs failed validation'); return { promptId: 'p' }; } });
  const recs = await runCase(caseDef, { ...opts, seeds: [1001, 2002] }, deps);
  assert.deepEqual(recs.map((r) => r.state), ['error', 'success']);
  assert.equal(recs[0].errorClass, 'other');
  assert.match(recs[0].errorMessage, /failed validation/);
  assert.deepEqual(recs[0].outputs, []);
  assert.equal(calls.records.length, 2);
});
test('a failing interrupt after a timeout still records the timeout', async () => {
  const { deps } = fakeDeps({ waitForPrompt: async () => ({ state: 'timeout', outputs: [] }), interrupt: async () => { throw new Error('HTTP 500'); } });
  const [rec] = await runCase(caseDef, { ...opts, seeds: [1001] }, deps);
  assert.equal(rec.state, 'timeout');
  assert.match(rec.errorMessage, /interrupt failed: HTTP 500/);
});
test('a failing download keeps the record, omits the output and notes it', async () => {
  const { deps, calls } = fakeDeps({ downloadOutput: async () => { throw new Error('HTTP 404'); } });
  const [rec] = await runCase(caseDef, { ...opts, seeds: [1001] }, deps);
  assert.equal(rec.state, 'success');
  assert.deepEqual(rec.outputs, []);
  assert.match(rec.errorMessage, /download failed a\.png: HTTP 404/);
  assert.equal(calls.records.length, 1);
});
test('a connection error during download appends the record and then rejects', async () => {
  const { deps, calls } = fakeDeps({ downloadOutput: async () => { throw new ComfyConnectionError('http://x', new Error('refused')); } });
  await assert.rejects(runCase(caseDef, { ...opts, seeds: [1001, 2002] }, deps), ComfyConnectionError);
  assert.equal(calls.records.length, 1);
});
