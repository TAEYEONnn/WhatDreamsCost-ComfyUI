import path from 'node:path';
import crypto from 'node:crypto';
import { constants } from 'node:fs';
import { access, copyFile, mkdir, readdir, readFile, utimes, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { resolvePrivateDir } from './private-dir.mjs';
import { parseRunRecords } from './summarize.mjs';

const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.webp'];
const VIDEO_EXT = ['.mp4', '.webm', '.mov', '.mkv', '.gif'];
const exists = (p) => access(p).then(() => true, () => false);

export function selectForScoring(records, { label, groups }) {
  return records.filter((r) => r.state === 'success' && r.run === 1 && r.label === label && groups.includes(r.group));
}

export async function blindCopy(records, outDir, { privateDir, rng = (n) => crypto.randomBytes(n) }) {
  const startedAt = new Date();
  outDir = path.resolve(outDir);
  const keyPath = `${outDir}-key.json`;
  if (await exists(keyPath)) throw new Error(`대응표가 이미 있습니다: ${keyPath}`);
  if ((await readdir(outDir).catch((err) => { if (err.code === 'ENOENT') return []; throw err; })).length) {
    throw new Error(`채점 폴더가 비어 있지 않습니다: ${outDir}`);
  }
  const items = new Map(); // source -> {source, caseId, group, seed}, 같은 파일은 한 번만
  for (const r of records) {
    for (const source of r.outputs) if (!items.has(source)) items.set(source, { source, caseId: r.caseId, group: r.group, seed: r.seed });
  }
  const names = new Set();
  for (const it of items.values()) {
    const ext = path.extname(it.source).toLowerCase();
    it.kind = IMAGE_EXT.includes(ext) ? 'image' : VIDEO_EXT.includes(ext) ? 'video' : null;
    if (!it.kind) throw new Error(`지원하지 않는 확장자입니다: ${it.source}`);
    it.abs = path.join(privateDir, 'results', ...it.source.split('/'));
    if (!(await exists(it.abs))) throw new Error(`결과 파일이 없습니다: ${it.abs}`);
    for (let draw = 0; ; draw++) {
      if (draw >= 100) throw new Error('블라인드 이름을 100번 뽑아도 겹칩니다');
      it.blindName = rng(3).toString('hex') + ext;
      if (!names.has(it.blindName)) break;
    }
    names.add(it.blindName);
  }
  const sorted = [...items.values()].sort((a, b) => (a.blindName < b.blindName ? -1 : a.blindName > b.blindName ? 1 : 0));
  await mkdir(outDir, { recursive: true });
  // shortcut: ComfyUI embeds the workflow in PNG/MP4 metadata, so blind files must be viewed in a plain viewer, not opened in ComfyUI; strip metadata if scorers use ComfyUI.
  for (const it of sorted) {
    const dest = path.join(outDir, it.blindName);
    await copyFile(it.abs, dest, constants.COPYFILE_EXCL);
    await utimes(dest, startedAt, startedAt); // 이름순·날짜순으로 원본이 드러나지 않게
  }
  const key = sorted.map(({ blindName, caseId, group, seed, source }) => ({ blindName, caseId, group, seed, source }));
  await writeFile(keyPath, `${JSON.stringify(key, null, 2)}\n`);
  const header = 'file,kind,visual,consistency,adherence,motion,defects,notes';
  await writeFile(path.join(outDir, 'scores.csv'), `${[header, ...sorted.map((it) => `${it.blindName},${it.kind},,,,,,`)].join('\n')}\n`);
  return key;
}

async function main() {
  const gitRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  try {
    const { values } = parseArgs({ args: process.argv.slice(2), options: { label: { type: 'string', default: 'quality' }, groups: { type: 'string' }, out: { type: 'string' } } });
    if (!values.groups || !values.out) throw new Error('--groups와 --out이 필요합니다');
    const privateDir = resolvePrivateDir(process.env, gitRoot);
    const outDir = path.resolve(values.out);
    const rel = path.relative(privateDir, outDir);
    if (!(rel !== '' && !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep))) {
      throw new Error(`--out은 비공개 폴더(${privateDir}) 안의 하위 폴더여야 합니다: ${outDir}`);
    }
    const file = path.join(privateDir, 'results', 'runs.jsonl');
    let text;
    try { text = await readFile(file, 'utf8'); } catch (err) {
      if (err.code === 'ENOENT') throw new Error(`runs.jsonl이 없습니다: ${file}`);
      throw err;
    }
    const groups = values.groups.split(',').map((g) => g.trim()).filter(Boolean);
    const picked = selectForScoring(parseRunRecords(text), { label: values.label, groups });
    if (!picked.length) throw new Error('채점할 결과가 없습니다');
    const key = await blindCopy(picked, outDir, { privateDir });
    console.log(`${key.length}개 파일`);
    console.log(outDir);
    console.log(`${outDir}-key.json`);
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
