import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, extname } from 'node:path';
import { randomUUID } from 'node:crypto';

export class ComfyConnectionError extends Error {
  constructor(baseUrl, cause) {
    super(`ComfyUI에 연결하지 못했습니다: ${baseUrl}`, { cause });
    this.name = 'ComfyConnectionError';
  }
}

export class ComfyPromptError extends Error {
  constructor(status, body) {
    super(`ComfyUI가 프롬프트를 거부했습니다 (HTTP ${status}): ${String(body).slice(0, 500)}`);
    this.name = 'ComfyPromptError';
    this.status = status;
  }
}

const trimBase = (baseUrl) => baseUrl.replace(/\/$/, '');

async function request(baseUrl, path, init, opts = {}) {
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch;
  try {
    return await fetchImpl(`${trimBase(baseUrl)}${path}`, init);
  } catch (cause) {
    throw new ComfyConnectionError(baseUrl, cause);
  }
}

// R7: every endpoint except /prompt fails with a plain Error naming method, path and status.
async function requestOk(baseUrl, method, path, init, opts) {
  const res = await request(baseUrl, path, { method, ...init }, opts);
  if (!res.ok) throw new Error(`ComfyUI ${method} ${path} 실패 (HTTP ${res.status})`);
  return res;
}

const postJson = (body) => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export async function submitPrompt(baseUrl, workflow, opts = {}) {
  const res = await request(baseUrl, '/prompt', { method: 'POST', ...postJson({ prompt: workflow, client_id: opts.clientId ?? randomUUID() }) }, opts);
  if (!res.ok) throw new ComfyPromptError(res.status, await res.text());
  const data = await res.json();
  return { promptId: data.prompt_id };
}

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'webp']);
const VIDEO_EXT = new Set(['mp4', 'webm', 'mov', 'gif']);
function kindOf(filename) {
  const ext = extname(filename).slice(1).toLowerCase();
  return IMAGE_EXT.has(ext) ? 'image' : VIDEO_EXT.has(ext) ? 'video' : 'other';
}

export function readHistoryStatus(entry) {
  const status = entry?.status;
  const state = status?.status_str === 'success' ? 'success' : status?.status_str === 'error' ? 'error' : 'pending';
  const outputs = [];
  for (const [nodeId, out] of Object.entries(entry?.outputs ?? {})) {
    for (const value of Object.values(out ?? {})) {
      if (!Array.isArray(value)) continue;
      for (const item of value) {
        if (item && typeof item === 'object' && item.filename) {
          outputs.push({ nodeId, filename: item.filename, subfolder: item.subfolder ?? '', type: item.type ?? 'output', kind: kindOf(item.filename) });
        }
      }
    }
  }
  const message = (name) => (status?.messages ?? []).find((m) => m?.[0] === name)?.[1];
  const result = { state, outputs };
  // node ids ComfyUI served from its cache instead of executing
  const cachedNodes = message('execution_cached')?.nodes;
  if (Array.isArray(cachedNodes)) result.cachedNodes = cachedNodes;
  if (state === 'error') {
    const errorMessage = message('execution_error')?.exception_message;
    if (errorMessage !== undefined) result.errorMessage = errorMessage;
  }
  return result;
}

export async function waitForPrompt(baseUrl, promptId, opts = {}) {
  const { pollMs = 1000, timeoutMs, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = opts;
  const start = now();
  for (;;) {
    const res = await requestOk(baseUrl, 'GET', `/history/${encodeURIComponent(promptId)}`, undefined, opts);
    const entry = (await res.json())?.[promptId];
    if (entry) {
      const s = readHistoryStatus(entry);
      if (s.state !== 'pending') return s;
    }
    if (now() - start >= timeoutMs) return { state: 'timeout', outputs: [] };
    await sleep(pollMs);
  }
}

export async function uploadInput(baseUrl, localPath, opts = {}) {
  const { subfolder = 'bench', readFileImpl = readFile, uuid = randomUUID } = opts;
  const name = `${uuid()}${extname(localPath).toLowerCase()}`;
  const form = new FormData();
  form.append('image', new Blob([await readFileImpl(localPath)]), name);
  form.append('subfolder', subfolder);
  form.append('type', 'input');
  form.append('overwrite', 'true');
  const res = await requestOk(baseUrl, 'POST', '/upload/image', { body: form }, opts);
  const data = await res.json();
  return data.subfolder ? `${data.subfolder}/${data.name}` : data.name;
}

export async function downloadOutput(baseUrl, output, destPath, opts = {}) {
  const writeFileImpl = opts.writeFileImpl ?? (async (p, data) => { await mkdir(dirname(p), { recursive: true }); await writeFile(p, data); });
  const q = `filename=${encodeURIComponent(output.filename)}&subfolder=${encodeURIComponent(output.subfolder)}&type=${encodeURIComponent(output.type)}`;
  const res = await requestOk(baseUrl, 'GET', `/view?${q}`, undefined, opts);
  await writeFileImpl(destPath, new Uint8Array(await res.arrayBuffer()));
}

export async function freeMemory(baseUrl, opts = {}) {
  await requestOk(baseUrl, 'POST', '/free', postJson({ unload_models: true, free_memory: true }), opts);
}

export async function interrupt(baseUrl, opts = {}) {
  await requestOk(baseUrl, 'POST', '/interrupt', undefined, opts);
}

export async function getSystemStats(baseUrl, opts = {}) {
  return (await requestOk(baseUrl, 'GET', '/system_stats', undefined, opts)).json();
}
