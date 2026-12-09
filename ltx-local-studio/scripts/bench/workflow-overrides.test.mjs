import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBinding, applyOverrides, BindingMissingError } from './workflow-overrides.mjs';

const wf = { 6: { class_type: 'CLIPTextEncode', inputs: { text: 'old', clip: ['38', 0] } }, 72: { class_type: 'SamplerCustom', inputs: { noise_seed: 1 } } };

test('parseBinding splits node and field', () => assert.deepEqual(parseBinding('6:text'), { nodeId: '6', field: 'text' }));
test('parseBinding rejects other formats', () => assert.throws(() => parseBinding('6.text'), /노드:필드/));
test('parseBinding rejects empty parts and extra colons', () => {
  for (const bad of [':text', '6:', '6:a:b']) assert.throws(() => parseBinding(bad), /노드:필드 형식이 아닙니다/);
});
test('applyOverrides sets values without mutating the input', () => {
  const out = applyOverrides(wf, [{ nodeId: '6', field: 'text', value: 'new' }, { nodeId: '72', field: 'noise_seed', value: 1001 }]);
  assert.equal(out['6'].inputs.text, 'new');
  assert.equal(out['72'].inputs.noise_seed, 1001);
  assert.equal(wf['6'].inputs.text, 'old');
});
test('missing node throws', () => assert.throws(() => applyOverrides(wf, [{ nodeId: '99', field: 'text', value: 'x' }]), (e) => e instanceof BindingMissingError && e.nodeId === '99'));
test('missing field throws', () => assert.throws(() => applyOverrides(wf, [{ nodeId: '6', field: 'txt', value: 'x' }]), BindingMissingError));
test('linked input is not overwritten', () => assert.throws(() => applyOverrides(wf, [{ nodeId: '6', field: 'clip', value: 'x' }]), /연결된 입력/));
test('non-link array field can be overridden', () => {
  const w = { 5: { class_type: 'X', inputs: { vals: [1, 2, 3] } } };
  assert.deepEqual(applyOverrides(w, [{ nodeId: '5', field: 'vals', value: [4] }])['5'].inputs.vals, [4]);
});
