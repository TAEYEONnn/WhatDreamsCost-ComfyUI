import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const ARGS = ['--query-gpu=memory.used', '--format=csv,noheader,nounits'];
let warned = false;

export function parseMemoryUsedMiB(stdout) {
  const first = String(stdout).split(/\r?\n/)[0].trim();
  return /^\d+$/.test(first) ? Number(first) : null;
}

export function startVramSampler({ intervalMs = 500, execFileImpl = promisify(execFile) } = {}) {
  let peak = null;
  let missing = false;
  let inflight = null;
  const sample = async () => {
    if (missing) return;
    try {
      const { stdout } = await execFileImpl('nvidia-smi', ARGS, { timeout: 5000 }); // a hung driver must not block stop()
      const v = parseMemoryUsedMiB(stdout);
      if (v !== null && (peak === null || v > peak)) peak = v;
    } catch (err) {
      if (err?.code !== 'ENOENT') return; // transient failure of one sample
      missing = true;
      if (!warned) { warned = true; console.warn('nvidia-smi를 찾을 수 없어 VRAM을 측정하지 않습니다.'); }
    }
  };
  const tick = () => { if (!inflight) inflight = sample().finally(() => { inflight = null; }); };
  tick();
  const timer = setInterval(tick, intervalMs);
  return {
    async stop() {
      clearInterval(timer);
      await inflight;
      await sample();
      return missing ? null : peak;
    },
  };
}
