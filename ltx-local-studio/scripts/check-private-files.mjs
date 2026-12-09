import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MB = 1024 * 1024;
const SOURCE_OR_WEIGHTS = new Set(['.procreate', '.psd', '.safetensors', '.ckpt', '.gguf', '.pt', '.pth']);
const MEDIA = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.apng', '.mp4', '.mov', '.webm']);
const FIXTURES_PREFIX = 'ltx-local-studio/benchmarks/fixtures/';

export function loadNamePatterns(text) {
  return text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
}

export function matchesPrivateName(text, namePatterns) {
  const lower = text.toLowerCase();
  return namePatterns.some((n) => lower.includes(n.toLowerCase()));
}

function reasonFor({ path: p, size }, namePatterns) {
  const ext = path.posix.extname(p).toLowerCase();
  if (SOURCE_OR_WEIGHTS.has(ext)) return 'source-or-weights';
  if (MEDIA.has(ext) && size > (p.startsWith(FIXTURES_PREFIX) ? 5 * MB : MB)) return 'large-media';
  if (p.split('/').slice(0, -1).includes('private-data')) return 'private-dir';
  if (matchesPrivateName(p, namePatterns)) return 'private-name';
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

function main(mode) {
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const git = (args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * MB });
  const list = (args) => git(args).split('\0').filter(Boolean);
  const entries = mode === '--staged'
    ? list(['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']).map((p) => ({ path: p, size: Number(git(['cat-file', '-s', `:${p}`])) }))
    : list(['ls-files', '--full-name', '-z']).filter((p) => existsSync(path.join(root, p))).map((p) => ({ path: p, size: statSync(path.join(root, p)).size }));
  const patternFile = path.join(root, 'ltx-local-studio', '.private-patterns');
  const namePatterns = existsSync(patternFile) ? loadNamePatterns(readFileSync(patternFile, 'utf8')) : [];
  const blocked = findBlockedPaths(entries, { namePatterns });
  for (const b of blocked) console.error(`${b.path}: ${b.reason}`);
  process.exit(blocked.length ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const mode = process.argv[2];
  if (mode !== '--staged' && mode !== '--all') {
    console.error('usage: check-private-files.mjs --staged | --all');
    process.exit(2);
  }
  main(mode);
}
