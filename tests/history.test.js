import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { historyDetail } from '../server/history.js';

const codes = 'QUOTA_EXHAUSTED RATE_LIMIT AUTH_FAILED INVALID_API_KEY CLI_UNAVAILABLE MODEL_UNAVAILABLE PROVIDER_UNAVAILABLE NETWORK_ERROR TIMEOUT INVALID_RESULT CONFIG_CHANGED CLI_FAILED EMPTY_RESULT PREFLIGHT_REJECTED INVALID_RESULT_OR_EVIDENCE'.split(' ');
const head = 'a'.repeat(40);
const log = 'verification-' + 'b'.repeat(32) + '.log';
const fixture = {
  id: 'a'.repeat(32), risk: 'R3', pr: 22, stages: Object.fromEntries(['pre','formal'].map(role => [role,{enabled:true, source:'config', runs:1}])), recheck_required: ['F1'],
  reviews: [{ id: 'execution', role: 'formal', branch: 'topic', snapshot: { head, base: head }, previous: head,
    status: 'LGTM', current_status: 'INCOMPLETE', last_failure: 'EMPTY_RESULT', imported: true,
    continuation: { round: 4, scope: 'scope' }, attempt: { tool: 'pi', model: 'test', owner_ref: 'password=hidden' },
    checks: [{ id:'check', result:'verified', evidence:'check-ref', raw:'hidden' }],
    findings: [{ id: 'F1', path: 'a.js', start: 1, end: 2, severity: 'P1', state: 'verified', layer: 'index',
      problem: '<script>bad()</script>', evidence:'check-ref', disputed:true, history:[{state:'candidate'}] }] }],
  events: [{action:'task created'}, ...codes.map(error => ({action:'dispatch outcome incomplete', error, delivery:'unknown'}))],
  fixes: [{ findings:['F1'], outcome:'passed', evidence:'fix-ref' }],
  verifications: [{ command:['bash','./scripts/verify.sh'], exit_code:0, outcome:'passed', evidence_version:head, snapshot:{head}, log, stdout:'hidden' }],
};

test('AC-20 projects safe review, finding, fix, verification and delivery metadata', () => {
  const t = historyDetail(fixture);
  const r = t.reviews[0];
  assert.deepEqual([r.status,r.current_status,r.head,r.base,r.previous,r.last_failure], ['LGTM','INCOMPLETE',head,head,head,'EMPTY_RESULT']);
  assert.deepEqual([r.attempt.model,r.continuation.round,r.imported,r.checks[0].evidence],['test',4,true,'check-ref']);
  const f = r.findings[0];
  assert.deepEqual([f.state,f.layer,f.recheckRequired,f.disputed,f.history[0].state],['verified','index',true,true,'candidate']);
  assert.deepEqual(t.fixes, fixture.fixes);
  assert.deepEqual(t.verifications,[{outcome:'passed',exit_code:0,command:['bash','./scripts/verify.sh'],head,evidence_version:head,log}]);
  assert.deepEqual(t.events.slice(1).map(e => e.error),codes);
  assert.equal(t.events[0].role,null);
  assert.equal(t.events[0].delivery,null);
  assert.doesNotMatch(JSON.stringify(t), /hidden/);
});

test('history renderer escapes findings and distinguishes outcomes and unknown delivery', async () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url),'utf8');
  const html = await vm.runInNewContext('(async () => {' + app.slice(0,app.indexOf("document.addEventListener('click'")) +
    'historyView.detail = detail; return historyPage(); })()', {
    document:{querySelector:() => null}, localStorage:{getItem:() => null}, detail:historyDetail(fixture),
  });
  for (const value of ['历史结果（status）','当前快照有效性（current_status）','LGTM','INCOMPLETE','delivery=unknown','不会自动重发','INVALID_API_KEY','&lt;script&gt;',log]) {
    assert.ok(html.includes(value),value);
  }
  assert.doesNotMatch(html, /<script>/);
});
