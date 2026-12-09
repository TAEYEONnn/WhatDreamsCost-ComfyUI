import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify, parseArgs } from 'node:util';
import { mkdir, readFile, readdir, stat, statfs, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { getSystemStats } from './comfy-client.mjs';
import { resolvePrivateDir } from './private-dir.mjs';
import { loadNamePatterns, matchesPrivateName } from '../check-private-files.mjs';

const GIB = 1024 ** 3;
const gib = (bytes, digits) => (bytes == null ? null : Math.round((bytes / GIB) * 10 ** digits) / 10 ** digits);
const MODEL_EXTS = new Set(['.safetensors', '.gguf', '.ckpt', '.pt', '.pth', '.bin', '.onnx']);
const byCodeUnit = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function summarizeSystemStats(stats) {
  const s = stats?.system ?? {};
  return {
    os: s.os ?? null,
    comfyuiVersion: s.comfyui_version ?? null,
    pythonVersion: s.python_version ?? null,
    pytorchVersion: s.pytorch_version ?? null,
    ramTotalGiB: gib(s.ram_total, 1),
    gpus: (stats?.devices ?? []).map((d) => ({ name: d.name ?? null, vramTotalGiB: gib(d.vram_total, 1) })),
  };
}

export async function listModelFiles(modelsDir) {
  const out = [];
  async function walk(dir, rel) {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const relPath = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(path.join(dir, e.name), relPath);
      else if (e.isFile() && MODEL_EXTS.has(path.extname(e.name).toLowerCase())) {
        out.push({ relPath, sizeGiB: gib((await stat(path.join(dir, e.name))).size, 2) });
      }
    }
  }
  await walk(modelsDir, '');
  return out.sort((a, b) => byCodeUnit(a.relPath, b.relPath));
}

const execFileP = promisify(execFile);
// Public report: keep only http(s)/ssh/git URLs without credentials, or scp-like host:path; everything else is null.
export function sanitizeRemote(raw) {
  if (!raw) return null;
  const t = raw.trim();
  if (/^(https?|ssh|git):\/\//i.test(t)) {
    try {
      const u = new URL(t);
      u.username = ''; u.password = ''; u.search = ''; u.hash = '';
      return u.href;
    } catch { return null; }
  }
  const m = /^(?:[^@\s/\\:]+@)?([^@\s/\\:]+\.[^@\s/\\:]+):([^\s\\]\S*)$/.exec(t);
  return m ? `${m[1]}:${m[2]}` : null;
}

export async function listCustomNodes(customNodesDir, { execFileImpl = execFileP } = {}) {
  // Ceiling stops git from walking up into the ComfyUI repo for folders that are not repos themselves.
  const env = { ...process.env, GIT_CEILING_DIRECTORIES: path.resolve(customNodesDir) };
  const git = async (dir, ...args) => {
    try { return (await execFileImpl('git', ['-C', dir, ...args], { env })).stdout.trim() || null; } catch { return null; }
  };
  const entries = await readdir(customNodesDir, { withFileTypes: true });
  const nodes = [];
  for (const e of entries) {
    if (!e.isDirectory() || e.name === '__pycache__' || e.name.startsWith('.')) continue;
    const dir = path.join(customNodesDir, e.name);
    nodes.push({ name: e.name, gitRemote: sanitizeRemote(await git(dir, 'config', '--get', 'remote.origin.url')), gitCommit: await git(dir, 'rev-parse', 'HEAD') });
  }
  return nodes.sort((a, b) => byCodeUnit(a.name, b.name));
}

const v = (x) => (x == null ? '-' : x);

const HIDDEN = '(비공개 이름)';

export function toInventoryMarkdown({ system, cpuModel, diskFreeGiB, models, customNodes }, { namePatterns = [] } = {}) {
  const hit = (...xs) => xs.some((x) => x != null && matchesPrivateName(x, namePatterns));
  const gpus = system.gpus.length ? system.gpus.map((g) => `${v(g.name)} (VRAM ${v(g.vramTotalGiB)} GiB)`) : ['-'];
  return `${[
    '# 사양과 설치 목록',
    '',
    '## 사양',
    '',
    `- OS: ${v(system.os)}`,
    `- ComfyUI: ${v(system.comfyuiVersion)}`,
    `- Python: ${v(system.pythonVersion)}`,
    `- PyTorch: ${v(system.pytorchVersion)}`,
    `- RAM: ${v(system.ramTotalGiB)} GiB`,
    ...gpus.map((g) => `- GPU: ${g}`),
    `- CPU: ${v(cpuModel)}`,
    `- 남은 디스크: ${v(diskFreeGiB)} GiB`,
    '',
    '## 모델 파일',
    '',
    '| 파일 | 크기(GiB) | 라이선스 |',
    '| --- | --- | --- |',
    ...models.map((m) => `| ${hit(m.relPath) ? HIDDEN : m.relPath} | ${v(m.sizeGiB)} |  |`),
    '',
    '## 커스텀 노드',
    '',
    '| 이름 | 원격 | 커밋 |',
    '| --- | --- | --- |',
    ...customNodes.map((n) => (hit(n.name, n.gitRemote) ? `| ${HIDDEN} | - | ${v(n.gitCommit)} |` : `| ${n.name} | ${v(n.gitRemote)} | ${v(n.gitCommit)} |`)),
  ].join('\n')}\n`;
}

async function main() {
  const gitRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  try {
    const { values } = parseArgs({ args: process.argv.slice(2), options: { 'comfy-dir': { type: 'string' }, out: { type: 'string' }, 'base-url': { type: 'string', default: 'http://127.0.0.1:8188' } } });
    if (!values['comfy-dir'] || !values.out) throw new Error('--comfy-dir과 --out이 필요합니다');
    const comfyDir = path.resolve(values['comfy-dir']);
    try { if (!(await stat(comfyDir)).isDirectory()) throw new Error(); } catch { throw new Error(`ComfyUI 폴더가 없습니다: ${comfyDir}`); }
    const privateDir = resolvePrivateDir(process.env, gitRoot);
    const stats = await getSystemStats(values['base-url']);
    const cpuModel = os.cpus()[0]?.model ?? null;
    const fsStat = await statfs(comfyDir);
    const diskFreeGiB = gib(fsStat.bavail * fsStat.bsize, 1);
    const models = await listModelFiles(path.join(comfyDir, 'models'));
    const customNodes = await listCustomNodes(path.join(comfyDir, 'custom_nodes'));
    const patternFile = path.join(gitRoot, 'ltx-local-studio', '.private-patterns');
    let namePatterns = [];
    try { namePatterns = loadNamePatterns(await readFile(patternFile, 'utf8')); } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      console.warn('.private-patterns가 없어 비공개 이름 가리기를 건너뜁니다');
    }
    const jsonPath = path.join(privateDir, 'results', 'inventory.json');
    await mkdir(path.dirname(jsonPath), { recursive: true });
    await writeFile(jsonPath, JSON.stringify({ generatedAt: new Date().toISOString(), comfyDir, systemStats: stats, cpuModel, diskFreeGiB, models, customNodes }, null, 2));
    const out = path.resolve(values.out);
    await mkdir(path.dirname(out), { recursive: true });
    await writeFile(out, toInventoryMarkdown({ system: summarizeSystemStats(stats), cpuModel, diskFreeGiB, models, customNodes }, { namePatterns }));
    console.log(jsonPath);
    console.log(out);
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
