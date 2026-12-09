import path from 'node:path';
import { createHash } from 'node:crypto';
import { access, appendFile, mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { resolvePrivateDir } from './private-dir.mjs';
import { ComfyConnectionError, ComfyPromptError, downloadOutput, freeMemory, interrupt, submitPrompt, uploadInput, waitForPrompt } from './comfy-client.mjs';
import { applyOverrides, parseBinding } from './workflow-overrides.mjs';
import { startVramSampler } from './vram.mjs';
import { isMain } from '../is-main.mjs';

const OOM = /out of memory|OutOfMemoryError|Allocation on device|CUDA_ERROR_OUT_OF_MEMORY/i;
export const classifyError = (message) => (OOM.test(message) ? 'oom' : 'other');
const CACHED = 'cached: ComfyUI reused an earlier identical prompt; use --cold or restart ComfyUI to measure it';

export function expandPlaceholders(text, { repoDir, privateDir }) {
  for (const [token, base] of [['{repo}', repoDir], ['{private}', privateDir]]) {
    if (text === token || text.startsWith(`${token}/`)) {
      return path.join(base, ...text.slice(token.length).split('/').filter(Boolean));
    }
  }
  return path.normalize(text);
}

export async function loadCases(file) {
  const data = JSON.parse(await readFile(file, 'utf8'));
  if (data?.version !== 1 || !Array.isArray(data.cases)) {
    throw new Error(`케이스 파일 형식이 잘못되었습니다. {"version": 1, "cases": [...]} 이어야 합니다 (version): ${file}`);
  }
  return data.cases;
}

const exists = (p) => access(p).then(() => true, () => false);
const bindings = (caseDef) => [
  ...Object.entries(caseDef.set ?? {}).map(([k, value]) => ({ key: k, value })),
  ...(caseDef.seedBinding ? [{ key: caseDef.seedBinding, value: 0 }] : []),
  ...Object.keys(caseDef.uploads ?? {}).map((k) => ({ key: k, value: '' })),
];
const toOverrides = (list) => list.map(({ key, value }) => ({ ...parseBinding(key), value }));

export async function validateCase(caseDef, { repoDir, privateDir, runs = 1, existsImpl = exists, readFileImpl = readFile }) {
  const problems = [];
  if (!(caseDef.timeoutMinutes > 0)) problems.push('timeoutMinutes가 없거나 0 이하입니다');
  // R13: without a seed to vary, runs 2..N repeat one prompt and ComfyUI serves them from its cache
  if (runs > 1 && !caseDef.seedBinding) problems.push('--runs가 2 이상이면 seedBinding이 필요합니다');
  const wfPath = expandPlaceholders(caseDef.workflow, { repoDir, privateDir });
  if (!(await existsImpl(wfPath))) {
    problems.push(`워크플로 파일이 없습니다: ${wfPath}`);
    return problems;
  }
  try {
    applyOverrides(JSON.parse(await readFileImpl(wfPath, 'utf8')), toOverrides(bindings(caseDef)));
  } catch (err) {
    problems.push(err.message);
  }
  for (const raw of Object.values(caseDef.uploads ?? {})) {
    if (raw.startsWith('{private}/results/')) continue; // produced by an earlier case
    const p = expandPlaceholders(raw, { repoDir, privateDir });
    if (!(await existsImpl(p))) problems.push(`업로드 파일이 없습니다: ${p}`);
  }
  return problems;
}

export async function runCase(caseDef, { seeds, runs = 1, cold = false, label, baseUrl, repoDir, privateDir }, deps) {
  const { comfy } = deps;
  const wfText = await deps.readFileImpl(expandPlaceholders(caseDef.workflow, { repoDir, privateDir }), 'utf8');
  const workflow = JSON.parse(wfText);
  const workflowSha256 = createHash('sha256').update(wfText).digest('hex');
  applyOverrides(workflow, toOverrides(bindings(caseDef))); // fail before any network call

  const fixed = Object.entries(caseDef.set ?? {}).map(([k, value]) => ({ key: k, value }));
  for (const [key, raw] of Object.entries(caseDef.uploads ?? {})) {
    const ref = await comfy.uploadInput(baseUrl, expandPlaceholders(raw, { repoDir, privateDir }), { subfolder: caseDef.uploadSubfolder ?? 'bench' });
    fixed.push({ key, value: ref });
  }
  const records = [];
  let first = true;
  for (const baseSeed of seeds) {
    for (let run = 1; run <= runs; run++) {
      const seed = baseSeed + (run - 1); // R13: an identical prompt would come from ComfyUI's cache
      const isCold = cold && first;
      if (isCold) await comfy.freeMemory(baseUrl);
      first = false;
      const list = caseDef.seedBinding ? [...fixed, { key: caseDef.seedBinding, value: seed }] : fixed;
      const wf = applyOverrides(workflow, toOverrides(list));
      const startedAt = new Date(deps.now()).toISOString();
      const sampler = deps.startVramSampler({});
      const t0 = deps.now();
      let result;
      let peakVramMiB = null;
      let submitted = false;
      let fatal = null; // a lost connection or a failed wait is rethrown after the record is written
      try {
        const { promptId } = await comfy.submitPrompt(baseUrl, wf);
        submitted = true;
        result = await comfy.waitForPrompt(baseUrl, promptId, { timeoutMs: caseDef.timeoutMinutes * 60000 });
      } catch (err) {
        if (submitted) fatal = err; // R17: ComfyUI failed mid-generation
        else if (!(err instanceof ComfyPromptError)) throw err;
        result = { state: 'error', errorMessage: err.message, outputs: [] };
      } finally {
        peakVramMiB = await sampler.stop();
      }
      if (result.cachedNodes && Object.keys(wf).every((id) => result.cachedNodes.includes(id))) {
        result = { state: 'error', errorMessage: CACHED, outputs: [] }; // R13: nothing was generated
      }
      const wallMs = deps.now() - t0;
      const notes = result.errorMessage ? [result.errorMessage] : [];
      const guard = (err, text) => {
        if (err instanceof ComfyConnectionError) fatal ??= err;
        notes.push(`${text}: ${err.message}`);
      };
      if (result.state === 'timeout') {
        try { await comfy.interrupt(baseUrl); } catch (err) { guard(err, 'interrupt failed'); }
      }
      const perNode = new Map();
      const outputs = [];
      for (const out of (result.outputs ?? []).filter((o) => o.type === 'output')) { // temp previews are not results
        const index = perNode.get(out.nodeId) ?? 0;
        perNode.set(out.nodeId, index + 1);
        const file = `${seed}-r${run}-${out.nodeId}-${index}.${path.extname(out.filename).slice(1).toLowerCase()}`;
        try {
          // a re-run with the same label overwrites the earlier files
          await comfy.downloadOutput(baseUrl, out, path.join(privateDir, 'results', caseDef.id, label, file));
          outputs.push(`${caseDef.id}/${label}/${file}`);
        } catch (err) { guard(err, `download failed ${out.filename}`); }
      }
      const record = {
        caseId: caseDef.id, group: caseDef.group, kind: caseDef.kind, label, workflow: caseDef.workflow, workflowSha256,
        seed, run, cold: isCold, startedAt, wallMs, peakVramMiB, state: result.state,
        errorClass: result.state === 'error' ? classifyError(result.errorMessage ?? '') : null,
        errorMessage: notes.length ? notes.join('; ').slice(0, 500) : null, outputs,
      };
      await deps.appendRecord(record);
      records.push(record);
      if (fatal) throw fatal;
    }
  }
  return records;
}

function parseCli(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      cases: { type: 'string' }, case: { type: 'string' }, seeds: { type: 'string' }, runs: { type: 'string', default: '1' },
      cold: { type: 'boolean', default: false }, label: { type: 'string', default: 'quality' }, 'dry-run': { type: 'boolean', default: false },
      'base-url': { type: 'string', default: 'http://127.0.0.1:8188' },
    },
  });
  if (!values.cases || !values.case) throw new Error('--cases와 --case가 필요합니다');
  const runs = Number(values.runs);
  if (!Number.isInteger(runs) || runs < 1) throw new Error('--runs는 1 이상의 정수여야 합니다');
  const seeds = values.seeds?.split(',').map((s) => Number(s.trim()));
  if (seeds?.some((n) => !Number.isInteger(n))) throw new Error('--seeds는 쉼표로 구분한 정수여야 합니다');
  return { ...values, runs, seeds };
}

async function main() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const repoDir = path.resolve(here, '..', '..');
  const gitRoot = path.resolve(here, '..', '..', '..');
  try {
    const args = parseCli(process.argv.slice(2));
    const privateDir = resolvePrivateDir(process.env, gitRoot);
    const all = await loadCases(args.cases);
    const ids = args.case.split(',');
    const selected = args.case === 'all' ? all : ids.map((id) => {
      const c = all.find((x) => x.id === id);
      if (!c) throw new Error(`알 수 없는 케이스입니다: ${id}`);
      return c;
    });
    let bad = false;
    for (const c of selected) {
      const problems = await validateCase(c, { repoDir, privateDir, runs: args.runs });
      if (problems.length) { bad = true; console.error(`${c.id}\n${problems.map((p) => `  - ${p}`).join('\n')}`); }
      else if (args['dry-run']) console.log(`OK ${c.id}`);
    }
    if (bad) process.exit(2);
    if (args['dry-run']) return;

    const resultsDir = path.join(privateDir, 'results');
    const deps = {
      comfy: { submitPrompt, waitForPrompt, uploadInput, downloadOutput, freeMemory, interrupt },
      startVramSampler, now: Date.now, readFileImpl: readFile,
      appendRecord: async (r) => {
        await mkdir(resultsDir, { recursive: true });
        await appendFile(path.join(resultsDir, 'runs.jsonl'), `${JSON.stringify(r)}\n`);
        console.log(`${r.caseId} seed=${r.seed} run=${r.run} ${r.state} ${(r.wallMs / 1000).toFixed(1)}s`);
      },
    };
    for (const c of selected) {
      await runCase(c, { seeds: args.seeds ?? c.seeds ?? [1001], runs: args.runs, cold: args.cold, label: args.label, baseUrl: args['base-url'], repoDir, privateDir }, deps);
    }
  } catch (err) {
    // every failure here is a config/connection/format problem; generation failures are recorded, not thrown
    console.error(err.message);
    process.exit(2);
  }
}

if (isMain(import.meta.url)) await main();
