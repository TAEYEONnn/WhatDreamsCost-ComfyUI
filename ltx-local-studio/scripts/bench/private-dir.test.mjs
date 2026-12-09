import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, stat } from 'node:fs/promises';
import { resolvePrivateDir, PrivateDirError, PRIVATE_SUBDIRS, ensurePrivateLayout } from './private-dir.mjs';

test('throws when STUDIO_PRIVATE_DATA_DIR is unset', () => {
  assert.throws(() => resolvePrivateDir({}, '/repo'), PrivateDirError);
});
test('throws when the dir is inside the repo', () => {
  assert.throws(() => resolvePrivateDir({ STUDIO_PRIVATE_DATA_DIR: '/repo/data' }, '/repo', { platform: 'linux' }), /저장소 안/);
});
test('allows a sibling dir that shares the repo name prefix', () => {
  assert.equal(resolvePrivateDir({ STUDIO_PRIVATE_DATA_DIR: '/repo-data' }, '/repo', { platform: 'linux' }), '/repo-data');
});
test('compares case-insensitively on win32', () => {
  assert.throws(() => resolvePrivateDir({ STUDIO_PRIVATE_DATA_DIR: 'C:\\Work\\Repo\\data' }, 'c:\\work\\repo', { platform: 'win32' }), /저장소 안/);
});
test('rejects a relative STUDIO_PRIVATE_DATA_DIR (R1)', () => {
  assert.throws(() => resolvePrivateDir({ STUDIO_PRIVATE_DATA_DIR: 'private-data' }, '/repo', { platform: 'linux' }), (e) => e instanceof PrivateDirError && /절대 경로/.test(e.message));
  assert.throws(() => resolvePrivateDir({ STUDIO_PRIVATE_DATA_DIR: 'data\\private' }, 'C:\\repo', { platform: 'win32' }), PrivateDirError);
});
test('a folder whose name starts with two dots is inside the repo', () => {
  assert.throws(() => resolvePrivateDir({ STUDIO_PRIVATE_DATA_DIR: '/repo/..cache' }, '/repo', { platform: 'linux' }), /저장소 안/);
  assert.throws(() => resolvePrivateDir({ STUDIO_PRIVATE_DATA_DIR: 'C:\\repo\\..cache' }, 'C:\\repo', { platform: 'win32' }), /저장소 안/);
  assert.equal(resolvePrivateDir({ STUDIO_PRIVATE_DATA_DIR: '/data' }, '/repo', { platform: 'linux' }), '/data');
});
test('ensurePrivateLayout creates every subfolder', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'priv-'));
  await ensurePrivateLayout(dir);
  for (const sub of PRIVATE_SUBDIRS) assert.ok((await stat(path.join(dir, sub))).isDirectory());
});
