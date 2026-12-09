export class BindingMissingError extends Error {
  constructor(message, nodeId, field) {
    super(message);
    this.name = 'BindingMissingError';
    this.nodeId = nodeId;
    this.field = field;
  }
}

export function parseBinding(text) {
  const parts = String(text).split(':');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new Error(`노드:필드 형식이 아닙니다: ${text}`);
  }
  return { nodeId: parts[0], field: parts[1] };
}

export function applyOverrides(workflow, overrides) {
  const out = structuredClone(workflow);
  for (const { nodeId, field, value } of overrides) {
    const inputs = Object.hasOwn(out, nodeId) ? out[nodeId]?.inputs : undefined;
    if (inputs === null || typeof inputs !== 'object') {
      throw new BindingMissingError(`노드 ${nodeId}를 찾을 수 없습니다 (필드 ${field})`, nodeId, field);
    }
    if (!Object.hasOwn(inputs, field)) {
      throw new BindingMissingError(`노드 ${nodeId}에 입력 필드 ${field}가 없습니다`, nodeId, field);
    }
    const v = inputs[field];
    if (Array.isArray(v) && v.length === 2 && (typeof v[0] === 'string' || typeof v[0] === 'number') && typeof v[1] === 'number') {
      throw new BindingMissingError(`노드 ${nodeId}의 ${field}는 연결된 입력이라 값을 바꿀 수 없습니다`, nodeId, field);
    }
    inputs[field] = value;
  }
  return out;
}
