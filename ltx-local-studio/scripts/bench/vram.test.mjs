import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseMemoryUsedMiB, startVramSampler } from './vram.mjs';

test('parses MiB of GPU 0', () => assert.equal(parseMemoryUsedMiB('7421\n312\n'), 7421));
test('returns null on garbage', () => assert.equal(parseMemoryUsedMiB('N/A'), null));
test('sampler keeps the peak', async () => {
  const values = ['100', '900', '400']; let i = 0;
  const s = startVramSampler({ intervalMs: 1, execFileImpl: async () => ({ stdout: values[Math.min(i++, 2)] }) });
  await sleep(20);
  assert.equal(await s.stop(), 900);
});
test('sampler returns null when nvidia-smi is missing', async () => {
  const s = startVramSampler({ intervalMs: 1, execFileImpl: async () => { const e = new Error('spawn nvidia-smi ENOENT'); e.code = 'ENOENT'; throw e; } });
  await sleep(10);
  assert.equal(await s.stop(), null);
});
