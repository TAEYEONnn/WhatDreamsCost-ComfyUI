import { test } from 'node:test';
import assert from 'node:assert/strict';
import { submitPrompt, ComfyConnectionError, ComfyPromptError, readHistoryStatus, waitForPrompt, uploadInput, downloadOutput, freeMemory, interrupt, getSystemStats } from './comfy-client.mjs';

const BASE = 'http://127.0.0.1:8188';
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });

test('submitPrompt returns the prompt id', async () => {
  const fetchImpl = async (url, init) => { assert.equal(url, `${BASE}/prompt`); return json({ prompt_id: 'p1' }); };
  assert.deepEqual(await submitPrompt(BASE, { 1: {} }, { fetchImpl }), { promptId: 'p1' });
});
test('connection failure names the base URL', async () => {
  const fetchImpl = async () => { throw new TypeError('fetch failed'); };
  await assert.rejects(submitPrompt(BASE, {}, { fetchImpl }), (e) => e instanceof ComfyConnectionError && e.message.includes(BASE));
});
test('readHistoryStatus reads the execution error message', () => {
  const entry = { status: { status_str: 'error', completed: false, messages: [['execution_error', { exception_message: 'Allocation on device' }]] }, outputs: {} };
  assert.deepEqual(readHistoryStatus(entry), { state: 'error', errorMessage: 'Allocation on device', outputs: [] });
});
test('readHistoryStatus collects outputs with kind', () => {
  const entry = { status: { status_str: 'success', completed: true }, outputs: {
    9: { images: [{ filename: 'a.png', subfolder: '', type: 'output' }] },
    81: { images: [{ filename: 'v.mp4', subfolder: 'video', type: 'output' }], animated: [true] } } };
  assert.deepEqual(readHistoryStatus(entry).outputs, [
    { nodeId: '9', filename: 'a.png', subfolder: '', type: 'output', kind: 'image' },
    { nodeId: '81', filename: 'v.mp4', subfolder: 'video', type: 'output', kind: 'video' }]);
});
test('waitForPrompt times out', async () => {
  let t = 0;
  const r = await waitForPrompt(BASE, 'p1', { fetchImpl: async () => json({}), pollMs: 1000, timeoutMs: 3000, now: () => t, sleep: async (ms) => { t += ms; } });
  assert.equal(r.state, 'timeout');
});
test('uploadInput sends a uuid name and returns subfolder/name', async () => {
  let sent;
  const fetchImpl = async (url, init) => { sent = init.body; return json({ name: `${'0'.repeat(8)}-0000-0000-0000-${'0'.repeat(12)}.png`, subfolder: 'bench', type: 'input' }); };
  const ref = await uploadInput(BASE, '/tmp/한글 이름 사진.PNG', { fetchImpl, readFileImpl: async () => Buffer.from('x'), uuid: () => '00000000-0000-0000-0000-000000000000' });
  assert.equal(sent.get('image').name, '00000000-0000-0000-0000-000000000000.png');
  assert.equal(sent.get('subfolder'), 'bench');
  assert.equal(ref, 'bench/00000000-0000-0000-0000-000000000000.png');
});
test('freeMemory unloads models', async () => {
  let body;
  await freeMemory(BASE, { fetchImpl: async (url, init) => { assert.equal(url, `${BASE}/free`); body = JSON.parse(init.body); return json({}); } });
  assert.deepEqual(body, { unload_models: true, free_memory: true });
});

// Additions beyond the brief
test('submitPrompt cuts the error body to 500 characters', async () => {
  const fetchImpl = async () => ({ ok: false, status: 400, text: async () => 'x'.repeat(900) });
  await assert.rejects(submitPrompt(BASE, {}, { fetchImpl }), (e) => e instanceof ComfyPromptError && e.message.includes('x'.repeat(500)) && !e.message.includes('x'.repeat(501)));
});
test('non-prompt endpoints throw a plain Error naming method, path and status', async () => {
  const fetchImpl = async () => json({}, 500);
  await assert.rejects(freeMemory(BASE, { fetchImpl }), (e) => !(e instanceof ComfyPromptError) && e.message.includes('POST /free') && e.message.includes('500'));
});
test('waitForPrompt returns as soon as the prompt succeeds', async () => {
  const entry = { status: { status_str: 'success', completed: true }, outputs: {} };
  const r = await waitForPrompt(BASE, 'p1', { fetchImpl: async (url) => { assert.equal(url, `${BASE}/history/p1`); return json({ p1: entry }); }, timeoutMs: 5000, sleep: async () => assert.fail('no sleep') });
  assert.deepEqual(r, { state: 'success', outputs: [] });
});
test('downloadOutput encodes the query and writes the bytes', async () => {
  let url, written;
  await downloadOutput(BASE + '/', { nodeId: '1', filename: 'a b.mp4', subfolder: 'video\\x', type: 'output', kind: 'video' }, '/out/a.mp4', {
    fetchImpl: async (u) => { url = u; return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1, 2]).buffer }; },
    writeFileImpl: async (p, data) => { written = [p, [...data]]; } });
  assert.equal(url, `${BASE}/view?filename=a%20b.mp4&subfolder=video%5Cx&type=output`);
  assert.deepEqual(written, ['/out/a.mp4', [1, 2]]);
});
test('readHistoryStatus reads the node ids ComfyUI served from its cache', () => {
  const entry = { status: { status_str: 'success', completed: true, messages: [
    ['execution_start', { prompt_id: 'p1' }], ['execution_cached', { nodes: ['3', '9'], prompt_id: 'p1' }], ['execution_success', { prompt_id: 'p1' }]] }, outputs: {} };
  assert.deepEqual(readHistoryStatus(entry), { state: 'success', cachedNodes: ['3', '9'], outputs: [] });
});
test('interrupt posts and getSystemStats returns json', async () => {
  let call;
  await interrupt(BASE, { fetchImpl: async (u, i) => { call = [u, i.method]; return json({}); } });
  assert.deepEqual(call, [`${BASE}/interrupt`, 'POST']);
  assert.deepEqual(await getSystemStats(BASE, { fetchImpl: async (u) => { assert.equal(u, `${BASE}/system_stats`); return json({ a: 1 }); } }), { a: 1 });
});
