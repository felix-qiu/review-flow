import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyConfigChange, inspectConfig, validateShape } from '../server/config.js';

test('edits all four stage combinations while retaining JSONC comments and other settings', () => {
  const input = `{
  // 角色候选项
  "roles": {
    "pre": ["pi", "agv"]
  },
  "pre_pr_review": { "enabled": false, "max_fix_rounds": 2 }, // 前审
  "formal_review": { "enabled": false, "max_rounds": 3 }
}
`;
  for (const [pre, formal] of [[false, false], [false, true], [true, false], [true, true]]) {
    const draft = applyConfigChange(applyConfigChange(input, true, 'pre', pre), true, 'formal', formal);
    assert.match(draft, /\/\/ 角色候选项/);
    assert.match(draft, /\/\/ 前审/);
    const settings = inspectConfig(draft, true);
    assert.equal(settings.pre, pre);
    assert.equal(settings.formal, formal);
    assert.equal(settings.fixRounds, 2);
    assert.deepEqual(settings.roles.pre, ['pi', 'agv']);
  }
});

test('preserves legacy fields and updates all existing aliases together', () => {
  const input = '{"mode":"off","enabled":false,"max_review_runs":1,"pre_pr_review":{"enabled":false}}';
  const draft = applyConfigChange(input, false, 'pre', true);
  assert.deepEqual(JSON.parse(draft), {
    mode: 'observe', enabled: true, max_review_runs: 1, pre_pr_review: { enabled: true },
  });
  const modeOnly = applyConfigChange('{"mode":"off"}', false, 'pre', true);
  assert.deepEqual(JSON.parse(modeOnly), { mode: 'observe' });
});

test('rejects invalid rounds, duplicate fields, credential data, and JSON comments', () => {
  for (const input of [
    '{"formal_review":{"max_rounds":4}}',
    '{"pre_pr_review":{"max_fix_rounds":4}}',
    '{"mode":"off","mode":"observe"}',
    '{"api_key":"sensitive"}',
    '{"roles":{"formal":["unknown"]}}',
    '{"enabled":false // comment\n}',
    '{"tools":{"pi":{"enabled":true,"model":"provider/model"}}}',
  ]) assert.throws(() => validateShape(input, false), undefined, input);
});

test('candidate ordering and all three tool configurations survive form edits', () => {
  let draft = '{"roles":{"formal":["codex","pi"]},"tools":{}}';
  const tools = {
    codex: { provider: 'openai', path: 'codex', effort: 'high', timeout: 90 },
    pi: { provider: 'test', model: 'glm-5.3-flash', isolation_evidence: 'local reference' },
    agv: { provider: 'test', model: 'host-model', version: '1.2' },
  };
  for (const [name, fields] of Object.entries(tools)) {
    for (const [field, value] of Object.entries(fields)) {
      draft = applyConfigChange(draft, false, 'tools.' + name + '.' + field, value);
    }
  }
  draft = applyConfigChange(draft, false, 'roles.formal', ['pi', 'codex', 'agv']);
  const parsed = inspectConfig(draft, false);
  assert.deepEqual(parsed.roles.formal, ['pi', 'codex', 'agv']);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.tools)), tools);
});
