import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commitMessageBlocked, findBlockedPaths, loadNamePatterns, matchesPrivateName } from './check-private-files.mjs';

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

// Final fix wave (R6, R16).
const text = (s) => ({ path: 'docs/notes.md', size: Buffer.byteLength(s), content: Buffer.from(s) });
test('one entry per path, with the first matching reason in table order', () => {
  const all = (p, size) => ({ path: p, size, content: Buffer.from('zzsecret') });
  const blocked = findBlockedPaths([
    all('private-data/zzsecret.psd', 2 * MB), all('private-data/zzsecret.png', 2 * MB), all('private-data/zzsecret.md', 10),
    all('docs/zzsecret.md', 10), all('docs/notes.md', 10)], { namePatterns: ['zzsecret'] });
  assert.deepEqual(blocked.map((b) => b.reason), ['source-or-weights', 'large-media', 'private-dir', 'private-name', 'private-content']);
});
test('blocks staged text that contains a local name pattern, naming only the path', () => {
  assert.deepEqual(findBlockedPaths([text('see ZZSecret here\n')], { namePatterns: ['zzsecret'] }), [{ path: 'docs/notes.md', reason: 'private-content' }]);
  assert.deepEqual(reasons([text('nothing to see\n')], ['zzsecret']), []);
});
test('skips binary blobs and blobs over 2 MiB', () => {
  const nulAt = (i) => { const b = Buffer.alloc(9000, 'a'); b[i] = 0; return Buffer.concat([b, Buffer.from('zzsecret')]); };
  const blob = (content) => ({ path: 'a/b.dat', size: content.length, content });
  assert.deepEqual(reasons([blob(nulAt(7999)), blob(Buffer.alloc(2 * MB + 1, 'zzsecret '))], ['zzsecret']), []);
  assert.deepEqual(reasons([blob(nulAt(8000)), blob(Buffer.alloc(2 * MB, 'zzsecret '))], ['zzsecret']), ['private-content', 'private-content']);
});
test('name matching ignores the Unicode normalization form', () => {
  // made-up Hangul: composed in the text, decomposed jamo in the pattern
  assert.equal(matchesPrivateName('x가나y', ['가나']), true);
  assert.equal(matchesPrivateName('x가나y', ['가나']), true);
});
test('commit message check ignores comment lines', () => {
  assert.equal(commitMessageBlocked('docs: add ZZSecret notes\n', ['zzsecret']), true);
  assert.equal(commitMessageBlocked('docs: add notes\n\n# Changes to be committed:\n#\tnew file:   zzsecret.md\n', ['zzsecret']), false);
  assert.equal(commitMessageBlocked('docs: add notes\r\n\r\nbody mentions zzsecret\r\n', ['zzsecret']), true);
});
