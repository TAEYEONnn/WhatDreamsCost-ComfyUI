import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findBlockedPaths, loadNamePatterns } from './check-private-files.mjs';

const MB = 1024 * 1024;
const reasons = (entries, namePatterns = []) => findBlockedPaths(entries, { namePatterns }).map((b) => b.reason);

test('blocks source art and model weights at any size', () => {
  assert.deepEqual(reasons([{ path: 'a/x.psd', size: 1 }, { path: 'a/m.safetensors', size: 1 }, { path: 'x.procreate', size: 1 }]),
    ['source-or-weights', 'source-or-weights', 'source-or-weights']);
});
test('blocks media over 1 MiB outside fixtures', () => {
  assert.deepEqual(reasons([{ path: 'ltx-local-studio/a.png', size: MB + 1 }]), ['large-media']);
  assert.deepEqual(reasons([{ path: 'ltx-local-studio/a.png', size: MB }]), []);
});
test('allows media up to 5 MiB under benchmarks/fixtures', () => {
  assert.deepEqual(reasons([{ path: 'ltx-local-studio/benchmarks/fixtures/g.png', size: 5 * MB }]), []);
  assert.deepEqual(reasons([{ path: 'ltx-local-studio/benchmarks/fixtures/g.png', size: 5 * MB + 1 }]), ['large-media']);
});
test('blocks anything under a private-data directory', () => {
  assert.deepEqual(reasons([{ path: 'ltx-local-studio/private-data/notes.txt', size: 10 }]), ['private-dir']);
});
test('blocks local name patterns case-insensitively', () => {
  assert.deepEqual(reasons([{ path: 'docs/MASCOT-X-sheet.md', size: 10 }], ['mascot-x']), ['private-name']);
});
test('passes ordinary code files', () => {
  assert.deepEqual(reasons([{ path: 'ltx-local-studio/scripts/a.mjs', size: 2000 }]), []);
});
test('loadNamePatterns skips blanks and comments', () => {
  assert.deepEqual(loadNamePatterns('# memo\n\n mascot-x \nfoo\n'), ['mascot-x', 'foo']);
});
