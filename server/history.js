import { fail } from './files.js';
import { safeText } from './config.js';

const codes = new Set(('QUOTA_EXHAUSTED RATE_LIMIT AUTH_FAILED INVALID_API_KEY CLI_UNAVAILABLE MODEL_UNAVAILABLE ' +
  'PROVIDER_UNAVAILABLE NETWORK_ERROR TIMEOUT INVALID_RESULT CONFIG_CHANGED CLI_FAILED EMPTY_RESULT ' +
  'PREFLIGHT_REJECTED INVALID_RESULT_OR_EVIDENCE').split(' '));
const statuses = ['SKIPPED', 'PREPARED', 'INCOMPLETE', 'PASS', 'LGTM', 'BLOCKED', 'CANCELLED', 'Changes requested', 'FINDINGS'];
const findingStates = ['candidate', 'confirmed', 'false_positive', 'fixed', 'verified', 'unresolved'];
const list = value => Array.isArray(value) ? value : [];
const one = (value, choices) => choices.includes(value) ? value : null;
const code = value => codes.has(value) ? value : null;
const sha = value => typeof value === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value) ? value : null;
function clean(value) {
  if (typeof value === 'boolean' || Number.isSafeInteger(value)) return value;
  if (typeof value !== 'string') return null;
  try {
    safeText(value);
    if (/-----BEGIN |(?:token|secret|passwd)\s*[:=]|^diff --git|^@@ /im.test(value)) return '［已过滤］';
    return value.replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 512);
  } catch { return '［已过滤］'; }
}
const fields = (obj, keys) => Object.fromEntries(keys.split(' ').map(k => [k, clean(obj?.[k])]));
const logName = value => typeof value === 'string' && /^verification-[a-f0-9]{32}\.log$/.test(value) ? value : null;

function commandSummary(value) {
  const args = list(value);
  if (!args.length) return [];
  // These are the verification commands recorded by the pinned engine.
  const known = ['git diff --check refs/remotes/origin/main', 'bash ./scripts/verify.sh',
    'bash ./scripts/verify.sh --full', 'bash ./scripts/verify.sh --full --skip-windows-cross'];
  return args.every(arg => typeof arg === 'string' && !/\s/.test(arg)) &&
    known.includes(args.join(' ')) ? args : ['［已过滤］'];
}

export function historyDetail(s) {
  const recheck = list(s.recheck_required).map(clean);
  const reviews = list(s.reviews).map(r => ({
    ...fields(r, 'id role branch risk focus imported'), head: sha(r.snapshot?.head), base: sha(r.snapshot?.base),
    previous: sha(r.previous), status: one(r.status, statuses), current_status: one(r.current_status, statuses),
    attempt: r.attempt ? fields(r.attempt, 'tool provider model effort version owner_ref host_session isolation_evidence') : null,
    last_failure: code(r.last_failure), continuation: r.continuation ? fields(r.continuation, 'owner_ref round scope') : null,
    checks: list(r.checks).map(c => typeof c === 'string' ? clean(c) : fields(c, 'id result evidence')),
    findings: list(r.findings).map(f => ({ ...fields(f, 'id path start end layer confirms disputed problem evidence trigger impact recommendation resolution verifier'),
      severity: one(f.severity, ['P0','P1','P2','P3']), state: one(f.state, findingStates),
      recheckRequired: recheck.includes(f.id), history: list(f.history).map(h => fields(h, 'state path start end evidence')) })),
  }));
  const stages = {};
  for (const role of ['pre', 'formal']) {
    const stage = s.stages?.[role];
    if (typeof stage?.enabled !== 'boolean' || !['task', 'config', 'default'].includes(stage.source) ||
        !Number.isSafeInteger(stage.runs) || stage.runs < 0) fail('审核 CLI 状态接口不兼容。', 502);
    const summary = s[role];
    stages[role] = { ...fields(stage, 'enabled source runs'), status: one(summary?.status, statuses),
      failure: reviews.find(r => r.role === role && r.id === summary?.execution)?.last_failure ?? null,
      override: stage.source === 'task' ? (stage.enabled ? 'on' : 'off') : 'inherit' };
  }
  const blockers = list(s.review_blockers).filter(b => ['REVIEW_REQUIRED','OWNER_REQUIRED','HIGH_RISK_OPEN','VERIFIER_REQUIRED'].includes(b));
  return { ...fields(s, 'id pr halt'), risk: one(s.risk, ['R0','R1','R2','R3']), stages, blockers, review_blockers: blockers,
    selection: s.selection ? fields(s.selection, 'source mode') : null,
    handoff: s.handoff ? { ...fields(s.handoff, 'reason pr head execution owner_review'), log: logName(s.handoff.log),
      attempts: list(s.handoff.attempts).map(logName).filter(Boolean) } : null,
    recheck_required: recheck, reviews,
    fixes: list(s.fixes).map(f => ({ ...fields(f, 'outcome evidence'), findings: list(f.findings).map(clean) })),
    verifications: list(s.verifications).map(v => ({ ...fields(v, 'outcome exit_code'), command: commandSummary(v.command),
      head: sha(v.snapshot?.head), evidence_version: sha(v.evidence_version), log: logName(v.log) })),
    events: list(s.events).map(e => ({ ...fields(e, 'action role execution tool delivery finding choice time'), error: code(e.error) })),
  };
}
