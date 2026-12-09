import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmdirSync, symlinkSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

test('a CLI reached through a directory junction still runs its main', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'is-main-'));
  const link = path.join(dir, 'bench');
  symlinkSync(path.join(here, 'bench'), link, 'junction'); // a plain symlink outside Windows
  try {
    const r = spawnSync(process.execPath, [path.join(link, 'summarize.mjs')], { encoding: 'utf8' });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /^--title[^\n]*\n$/);
  } finally {
    unlinkSync(link); // removes the junction only; never a recursive delete through it
    rmdirSync(dir);
  }
});
