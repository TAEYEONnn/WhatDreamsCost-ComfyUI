import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { isMain } from '../is-main.mjs';

export class PrivateDirError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PrivateDirError';
  }
}

export const PRIVATE_SUBDIRS = ['reference', 'bench', 'results', 'scoring', 'approved', 'lora'];

export function resolvePrivateDir(env, repoRoot, opts = {}) {
  const platform = opts.platform ?? process.platform;
  const p = platform === 'win32' ? path.win32 : path.posix;
  const raw = env.STUDIO_PRIVATE_DATA_DIR;
  if (!raw || !raw.trim()) throw new PrivateDirError('STUDIO_PRIVATE_DATA_DIR이 설정되지 않았습니다. 저장소 밖 절대 경로를 지정하세요.');
  if (!p.isAbsolute(raw)) throw new PrivateDirError(`STUDIO_PRIVATE_DATA_DIR은 절대 경로여야 합니다 (absolute path required): ${raw}`);
  const dir = p.normalize(raw);
  const fold = (s) => (platform === 'win32' ? s.toLowerCase() : s);
  const rel = p.relative(fold(p.resolve(repoRoot)), fold(dir));
  if (rel !== '..' && !rel.startsWith(`..${p.sep}`) && !p.isAbsolute(rel)) { // '<repo>/..cache' is inside
    throw new PrivateDirError(`STUDIO_PRIVATE_DATA_DIR이 저장소 안에 있습니다: ${dir}`);
  }
  return dir;
}

export async function ensurePrivateLayout(dir) {
  for (const sub of PRIVATE_SUBDIRS) await mkdir(path.join(dir, sub), { recursive: true });
}

if (isMain(import.meta.url) && process.argv.includes('--init')) {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  try {
    const dir = resolvePrivateDir(process.env, repoRoot);
    await ensurePrivateLayout(dir);
    console.log(dir);
    for (const sub of PRIVATE_SUBDIRS) console.log(path.join(dir, sub));
  } catch (err) {
    if (!(err instanceof PrivateDirError)) throw err;
    console.error(err.message);
    process.exit(2);
  }
}
