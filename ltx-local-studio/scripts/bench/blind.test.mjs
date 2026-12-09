import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { mkdtemp, mkdir, writeFile, readdir, readFile } from 'node:fs/promises';
import { selectForScoring, blindCopy } from './blind.mjs';
import { parseRunRecords } from './summarize.mjs';

const rec = (o) => ({ caseId: 'image.klein4b.t2i.g01', group: 'image.klein4b', label: 'quality', seed: 1001, run: 1, state: 'success', outputs: ['image.klein4b.t2i.g01/1001-r1-9-0.png'], ...o });

test('selectForScoring keeps first runs of successful records in chosen groups', () => {
  const recs = [rec({}), rec({ run: 2 }), rec({ state: 'error' }), rec({ group: 'enhance.cutout' }), rec({ label: 'reliability' })];
  assert.equal(selectForScoring(recs, { label: 'quality', groups: ['image.klein4b'] }).length, 1);
});
test('blindCopy hides case ids and writes the key and sheet', async () => {
  const privateDir = await mkdtemp(path.join(os.tmpdir(), 'priv-'));
  await mkdir(path.join(privateDir, 'results', 'image.klein4b.t2i.g01'), { recursive: true });
  await writeFile(path.join(privateDir, 'results', 'image.klein4b.t2i.g01', '1001-r1-9-0.png'), 'x');
  const outDir = path.join(privateDir, 'scoring', 'phase-1a');
  let n = 0;
  const key = await blindCopy([rec({})], outDir, { privateDir, rng: () => Buffer.from([0xab, 0xcd, n++]) });
  const files = (await readdir(outDir)).filter((f) => f !== 'scores.csv');
  assert.deepEqual(files, ['abcd00.png']);
  assert.equal(key[0].caseId, 'image.klein4b.t2i.g01');
  assert.ok(JSON.parse(await readFile(`${outDir}-key.json`, 'utf8')).length === 1);
  const sheet = await readFile(path.join(outDir, 'scores.csv'), 'utf8');
  assert.equal(sheet.split('\n')[0], 'file,kind,visual,consistency,adherence,motion,defects,notes');
  assert.match(sheet, /^abcd00\.png,image,/m);
});

async function setup(files) {
  const privateDir = await mkdtemp(path.join(os.tmpdir(), 'priv-'));
  for (const f of files) {
    const abs = path.join(privateDir, 'results', ...f.split('/'));
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, 'x');
  }
  return privateDir;
}
const seq = () => { let n = 0; return () => Buffer.from([0, 0, n++]); };

test('blindCopy refuses an existing key file or a non-empty folder', async () => {
  const privateDir = await setup(['c/a.png']);
  const r = [rec({ outputs: ['c/a.png'] })];
  const outDir = path.join(privateDir, 'scoring', 's1');
  await blindCopy(r, outDir, { privateDir, rng: seq() });
  await assert.rejects(() => blindCopy(r, outDir, { privateDir, rng: seq() }));
  const out2 = path.join(privateDir, 'scoring', 's2');
  await mkdir(out2, { recursive: true });
  await writeFile(path.join(out2, 'scores.csv'), 'mine');
  await assert.rejects(() => blindCopy(r, out2, { privateDir, rng: seq() }));
  assert.equal(await readFile(path.join(out2, 'scores.csv'), 'utf8'), 'mine');
});
test('blindCopy throws on unknown extension or missing source before copying anything', async () => {
  const privateDir = await setup(['c/a.png', 'c/b.txt']);
  const outDir = path.join(privateDir, 'scoring', 's');
  await assert.rejects(() => blindCopy([rec({ outputs: ['c/a.png', 'c/b.txt'] })], outDir, { privateDir, rng: seq() }), /b\.txt/);
  await assert.rejects(() => blindCopy([rec({ outputs: ['c/a.png', 'c/nope.png'] })], outDir, { privateDir, rng: seq() }), /nope\.png/);
  await assert.rejects(() => readdir(outDir)); // never created
});
test('blindCopy copies a duplicated source once and sorts by blind name', async () => {
  const privateDir = await setup(['c/a.png', 'c/b.MP4']);
  const outDir = path.join(privateDir, 'scoring', 's') + path.sep;
  const draws = [[2, 0, 0], [1, 0, 0]];
  const key = await blindCopy([rec({ outputs: ['c/a.png', 'c/b.MP4'] }), rec({ seed: 2, outputs: ['c/a.png'] })], outDir, { privateDir, rng: () => Buffer.from(draws.shift()) });
  assert.deepEqual(key.map((k) => [k.blindName, k.source, k.seed]), [['010000.mp4', 'c/b.MP4', 1001], ['020000.png', 'c/a.png', 1001]]);
  assert.deepEqual((await readdir(path.join(privateDir, 'scoring', 's'))).sort(), ['010000.mp4', '020000.png', 'scores.csv']);
  const sheet = await readFile(path.join(privateDir, 'scoring', 's', 'scores.csv'), 'utf8');
  assert.ok(sheet.includes('010000.mp4,video,,,,,,\n020000.png,image,,,,,,\n') && !sheet.includes('\r'));
  await readFile(path.join(privateDir, 'scoring', 's-key.json'), 'utf8');
});
test('parseRunRecords skips blank lines and names the bad line', () => {
  assert.equal(parseRunRecords('{"a":1}\r\n\r\n{"a":2}\n').length, 2);
  assert.throws(() => parseRunRecords('{"a":1}\nnope\n'), /2/);
});
