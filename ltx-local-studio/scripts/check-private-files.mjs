import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { isMain } from './is-main.mjs';

const MB = 1024 * 1024;
const CONTENT_LIMIT = 2 * MB;
const SOURCE_OR_WEIGHTS = new Set(['.procreate', '.psd', '.safetensors', '.ckpt', '.gguf', '.pt', '.pth']);
const MEDIA = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.apng', '.mp4', '.mov', '.webm']);
const FIXTURES_PREFIX = 'ltx-local-studio/benchmarks/fixtures/';

export function loadNamePatterns(text) {
  return text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
}

const fold = (s) => s.normalize('NFC').toLowerCase();
export function matchesPrivateName(text, namePatterns) {
  const folded = fold(text);
  return namePatterns.some((n) => folded.includes(fold(n)));
}

function reasonFor({ path: p, size, content }, namePatterns) {
  const ext = path.posix.extname(p).toLowerCase();
  if (SOURCE_OR_WEIGHTS.has(ext)) return 'source-or-weights';
  if (MEDIA.has(ext) && size > (p.startsWith(FIXTURES_PREFIX) ? 5 * MB : MB)) return 'large-media';
  if (p.split('/').slice(0, -1).includes('private-data')) return 'private-dir';
  if (matchesPrivateName(p, namePatterns)) return 'private-name';
  // blobs over 2 MiB and binary blobs (a NUL in the first 8000 bytes, git's own test) are not scanned
  if (content && content.length <= CONTENT_LIMIT && !content.subarray(0, 8000).includes(0) && matchesPrivateName(content.toString('utf8'), namePatterns)) return 'private-content';
  return null;
}

export function findBlockedPaths(entries, { namePatterns }) {
  const blocked = [];
  for (const e of entries) {
    const reason = reasonFor(e, namePatterns);
    if (reason) blocked.push({ path: e.path, reason });
  }
  return blocked;
}

// shortcut: '#' lines are skipped as git's editor template, but `git commit -m` keeps them; check them too if that matters.
export function commitMessageBlocked(text, namePatterns) {
  return matchesPrivateName(text.split(/\r?\n/).filter((l) => !l.startsWith('#')).join('\n'), namePatterns);
}

function main(mode, msgFile) {
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const patternFile = path.join(root, 'ltx-local-studio', '.private-patterns');
  const namePatterns = existsSync(patternFile) ? loadNamePatterns(readFileSync(patternFile, 'utf8')) : [];
  if (mode === '--commit-msg') {
    const blocked = commitMessageBlocked(readFileSync(msgFile, 'utf8'), namePatterns);
    if (blocked) console.error('commit message: private-content');
    process.exit(blocked ? 1 : 0);
  }
  const git = (args, encoding = 'utf8') => execFileSync('git', args, { cwd: root, encoding, maxBuffer: 256 * MB });
  const list = (args) => git(args).split('\0').filter(Boolean);
  const staged = (p) => {
    const size = Number(git(['cat-file', '-s', `:${p}`]));
    return { path: p, size, content: namePatterns.length > 0 && size <= CONTENT_LIMIT ? git(['cat-file', 'blob', `:${p}`], 'buffer') : undefined };
  };
  const entries = mode === '--staged'
    ? list(['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']).map(staged)
    : list(['ls-files', '--full-name', '-z']).filter((p) => existsSync(path.join(root, p))).map((p) => ({ path: p, size: statSync(path.join(root, p)).size }));
  const blocked = findBlockedPaths(entries, { namePatterns });
  for (const b of blocked) console.error(`${b.path}: ${b.reason}`);
  process.exit(blocked.length ? 1 : 0);
}

if (isMain(import.meta.url)) {
  const [mode, msgFile] = process.argv.slice(2);
  if (mode !== '--staged' && mode !== '--all' && !(mode === '--commit-msg' && msgFile)) {
    console.error('usage: check-private-files.mjs --staged | --all | --commit-msg <file>');
    process.exit(2);
  }
  main(mode, msgFile);
}
