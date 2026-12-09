import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { summarizeSystemStats, listModelFiles, listCustomNodes, sanitizeRemote, toInventoryMarkdown } from './inventory.mjs';

test('summarizeSystemStats converts bytes to GiB', () => {
  const stats = { system: { os: 'nt', ram_total: 34359738368, comfyui_version: '0.43.0', python_version: '3.12.7', pytorch_version: '2.9.0+cu128' },
    devices: [{ name: 'cuda:0 NVIDIA GeForce RTX 3060 Ti', vram_total: 8589934592 }] };
  assert.deepEqual(summarizeSystemStats(stats), { os: 'nt', comfyuiVersion: '0.43.0', pythonVersion: '3.12.7', pytorchVersion: '2.9.0+cu128', ramTotalGiB: 32, gpus: [{ name: 'cuda:0 NVIDIA GeForce RTX 3060 Ti', vramTotalGiB: 8 }] });
});
test('listModelFiles finds model files with forward-slash paths', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'models-'));
  await mkdir(path.join(dir, 'diffusion_models'), { recursive: true });
  await mkdir(path.join(dir, 'loras', 'x'), { recursive: true });
  await writeFile(path.join(dir, 'diffusion_models', 'a.safetensors'), 'x');
  await writeFile(path.join(dir, 'loras', 'x', 'b.gguf'), 'x');
  await writeFile(path.join(dir, 'readme.txt'), 'x');
  assert.deepEqual((await listModelFiles(dir)).map((m) => m.relPath), ['diffusion_models/a.safetensors', 'loras/x/b.gguf']);
});
test('markdown has a license column and no absolute paths', () => {
  const md = toInventoryMarkdown({ system: summarizeSystemStats({ system: { ram_total: 0 }, devices: [] }), cpuModel: 'cpu', diskFreeGiB: 100, models: [{ relPath: 'a.safetensors', sizeGiB: 1.5 }], customNodes: [] });
  assert.match(md, /\| 파일 \| 크기\(GiB\) \| 라이선스 \|/);
  assert.ok(!md.includes(os.tmpdir()));
});

test('summarizeSystemStats gives null for missing values and renders them as -', () => {
  const s = summarizeSystemStats({});
  assert.deepEqual(s, { os: null, comfyuiVersion: null, pythonVersion: null, pytorchVersion: null, ramTotalGiB: null, gpus: [] });
  assert.match(toInventoryMarkdown({ system: s, cpuModel: null, diskFreeGiB: null, models: [], customNodes: [] }), /- OS: -/);
});
test('listModelFiles matches extensions case-insensitively', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'models-'));
  await writeFile(path.join(dir, 'A.SafeTensors'), 'x');
  assert.deepEqual((await listModelFiles(dir)).map((m) => m.relPath), ['A.SafeTensors']);
});
test('listCustomNodes strips userinfo, skips files/__pycache__/dotdirs, nulls on git failure', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'nodes-'));
  for (const d of ['b-node', 'a-node', '__pycache__', '.hidden']) await mkdir(path.join(dir, d));
  await writeFile(path.join(dir, 'single.py'), 'x');
  const execFileImpl = async (_cmd, args) => {
    if (args[1].endsWith('b-node')) throw new Error('not a repo');
    return { stdout: args.includes('rev-parse') ? 'abc123\n' : 'https://user:tok@github.com/o/r.git\n' };
  };
  assert.deepEqual(await listCustomNodes(dir, { execFileImpl }), [
    { name: 'a-node', gitRemote: 'https://github.com/o/r.git', gitCommit: 'abc123' },
    { name: 'b-node', gitRemote: null, gitCommit: null },
  ]);
});

test('sanitizeRemote keeps only credential-free remotes', () => {
  assert.equal(sanitizeRemote('https://u:p@ss@host.com/o/r.git?token=abc#x'), 'https://host.com/o/r.git');
  assert.equal(sanitizeRemote('ssh://git@host.com/o/r.git'), 'ssh://host.com/o/r.git');
  assert.equal(sanitizeRemote('git@github.com:o/r.git'), 'github.com:o/r.git');
  for (const bad of ['C:\\Users\\someone\\repo', 'a.b:\\x', '/home/someone/repo', 'file:///C:/Users/someone/repo', 'localhost:x', '']) assert.equal(sanitizeRemote(bad), null);
  const md = toInventoryMarkdown({ system: summarizeSystemStats({}), cpuModel: null, diskFreeGiB: null, models: [], customNodes: [{ name: 'n', gitRemote: sanitizeRemote('/home/someone/repo'), gitCommit: 'abc' }] });
  assert.ok(md.includes('| n | - | abc |') && !md.includes('someone'));
});
test('toInventoryMarkdown redacts names matching private patterns', () => {
  const md = toInventoryMarkdown({ system: summarizeSystemStats({}), cpuModel: null, diskFreeGiB: null,
    models: [{ relPath: 'loras/SecretChar.safetensors', sizeGiB: 1.5 }, { relPath: 'ok.safetensors', sizeGiB: 2 }],
    customNodes: [{ name: 'secretchar-nodes', gitRemote: 'https://h.com/x.git', gitCommit: 'abc' }, { name: 'fine', gitRemote: 'https://h.com/secretchar.git', gitCommit: 'def' }] }, { namePatterns: ['secretchar'] });
  assert.ok(!/secretchar/i.test(md));
  assert.ok(md.includes('| (비공개 이름) | 1.5 |  |') && md.includes('| (비공개 이름) | - | abc |') && md.includes('| (비공개 이름) | - | def |') && md.includes('| ok.safetensors | 2 |  |'));
});
test('listCustomNodes passes GIT_CEILING_DIRECTORIES set to the custom_nodes dir', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'nodes-'));
  await mkdir(path.join(dir, 'n'));
  const seen = [];
  await listCustomNodes(dir, { execFileImpl: async (_c, _a, opts) => { seen.push(opts?.env?.GIT_CEILING_DIRECTORIES); return { stdout: '' }; } });
  assert.deepEqual(seen, [path.resolve(dir), path.resolve(dir)]);
});
