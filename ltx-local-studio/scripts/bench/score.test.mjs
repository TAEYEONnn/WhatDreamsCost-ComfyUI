import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weightedScore, parseScoreSheet, aggregateScores } from './score.mjs';

test('video all 4 scores 80', () => assert.equal(weightedScore({ visual: 4, consistency: 4, adherence: 4, motion: 4, defects: 4 }, 'video'), 80));
test('image all 4 scores 80', () => assert.equal(weightedScore({ visual: 4, consistency: 4, adherence: 4, defects: 4 }, 'image'), 80));
test('video mixed scores 83', () => assert.equal(weightedScore({ visual: 5, consistency: 4, adherence: 4, motion: 3, defects: 5 }, 'video'), 83));
test('image renormalizes without motion', () => assert.equal(weightedScore({ visual: 5, consistency: 4, adherence: 4, defects: 5 }, 'image'), 88.75));
test('rejects out-of-range and missing scores', () => {
  assert.throws(() => weightedScore({ visual: 6, consistency: 4, adherence: 4, defects: 4 }, 'image'));
  assert.throws(() => weightedScore({ visual: 4, consistency: 4, adherence: 4, defects: 4 }, 'video'));
});
test('aggregateScores groups with pass flags', () => {
  const csv = 'file,kind,visual,consistency,adherence,motion,defects,notes\naaa111.png,image,4,4,4,,4,ok\nbbb222.png,image,4,4,3,,2,"soft, blurry"\n';
  const key = [{ blindName: 'aaa111.png', group: 'image.klein4b' }, { blindName: 'bbb222.png', group: 'image.klein4b' }];
  assert.deepEqual(aggregateScores(parseScoreSheet(csv), key), [{ group: 'image.klein4b', n: 2, mean: 75, preview: true, production: false }]);
});

test('weightedScore rejects unknown kind, non-integers and names the field', () => {
  const ok = { visual: 4, consistency: 4, adherence: 4, defects: 4 };
  assert.throws(() => weightedScore(ok, 'audio'));
  assert.throws(() => weightedScore({ ...ok, defects: 3.5 }, 'image'), /defects/);
  assert.throws(() => weightedScore({ ...ok, adherence: 0 }, 'image'), /adherence/);
  assert.equal(weightedScore({ ...ok, motion: 99 }, 'image'), 80); // image ignores motion
});
test('parseScoreSheet accepts BOM + CRLF, ignores notes commas, blank cells become undefined', () => {
  const csv = '﻿file,kind,visual,consistency,adherence,motion,defects,notes\r\na.png,image,4,3,2,,1,"a, b, c"\r\n\r\nb.mp4,video,5,5,5,5,5,x,y,z\r\n';
  assert.deepEqual(parseScoreSheet(csv), [
    { file: 'a.png', kind: 'image', scores: { visual: 4, consistency: 3, adherence: 2, motion: undefined, defects: 1 } },
    { file: 'b.mp4', kind: 'video', scores: { visual: 5, consistency: 5, adherence: 5, motion: 5, defects: 5 } },
  ]);
});
test('parseScoreSheet rejects a wrong header and short rows (naming the line)', () => {
  assert.throws(() => parseScoreSheet('file,kind\na.png,image\n'), /file,kind,visual/);
  const head = 'file,kind,visual,consistency,adherence,motion,defects,notes\n';
  assert.throws(() => parseScoreSheet(`${head}a.png,image,4,4\n`), /2/);
});
test('aggregateScores throws for a file missing from the key and names file on bad score', () => {
  const head = 'file,kind,visual,consistency,adherence,motion,defects,notes\n';
  assert.throws(() => aggregateScores(parseScoreSheet(`${head}zzz.png,image,4,4,4,,4,\n`), []), /zzz\.png/);
  assert.throws(() => aggregateScores(parseScoreSheet(`${head}a.png,image,4,4,4,,,\n`), [{ blindName: 'a.png', group: 'g' }]), /a\.png/);
});
test('aggregateScores sorts groups, ignores unscored key entries, flags from rounded mean', () => {
  const head = 'file,kind,visual,consistency,adherence,motion,defects,notes\n';
  const csv = `${head}b.png,image,5,5,5,,5,\na.png,image,4,4,4,,4,\n`;
  const key = [{ blindName: 'b.png', group: 'z' }, { blindName: 'a.png', group: 'a' }, { blindName: 'c.png', group: 'q' }];
  assert.deepEqual(aggregateScores(parseScoreSheet(csv), key), [
    { group: 'a', n: 1, mean: 80, preview: true, production: false },
    { group: 'z', n: 1, mean: 100, preview: true, production: true },
  ]);
});
