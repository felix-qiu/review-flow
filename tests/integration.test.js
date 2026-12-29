import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const engine = process.env.REVIEWFLOW_TEST_ENGINE;
const original = '{\n  // 保留中文注释\n  "mode": "off",\n  "formal_review": {"enabled": false, "max_rounds": 3},\n  "roles": {"pre": ["pi"]}\n}\n';

test('API uses the existing CLI and protects shared configuration, backup and task state', {
  skip: engine ? false : 'Set REVIEWFLOW_TEST_ENGINE to the verified review.py.',
}, async t => {
  const sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'review-flow-test-')));
  const repo = join(sandbox, 'repo');
  const another = join(sandbox, 'another');
  const config = join(sandbox, 'review.jsonc');
  const privateConfig = join(sandbox, 'other.json');
  const state = join(sandbox, 'state');
  for (const path of [repo, another]) execFileSync('git', ['init', '-q', path]);
  mkdirSync(state, { mode: 0o700 });
  writeFileSync(config, original, { mode: 0o600 });
  writeFileSync(privateConfig, '{"mode":"off"}\n');
  const cli = (target, configPath, ...args) => execFileSync('python3',
    [engine, '--repo', target, '--config', configPath, '--state-dir', state, ...args],
    { encoding: 'utf8' }).trim();
  const taskId = cli(repo, config, 'init', '--risk', 'R2');
  const child = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, REVIEWFLOW_PORT: '0', REVIEWFLOW_DATA_DIR: join(sandbox, 'app') },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    rmSync(sandbox, { recursive: true, force: true });
  });
  const [line] = await once(child.stdout, 'data');
  const origin = line.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0];
  const session = await fetch(origin + '/api/session').then(response => response.json());
  async function request(route, { method = 'GET', body, status = 200, token = session.token,
    from = origin } = {}) {
    const response = await fetch(origin + '/api/' + route, {
      method, headers: { Origin: from, 'X-ReviewFlow-Token': token,
        ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const value = await response.json();
    assert.equal(response.status, status, JSON.stringify(value));
    return value;
  }
  await request('projects', { token: '', status: 403 });
  await request('session', { from: 'https://other.example', status: 403 });
  const bind = (name, root, configPath) => request('projects', { method: 'POST',
    body: { name, root, enginePath: engine, configPath, statePath: state } });
  const a = await bind('Agent', repo, config);
  const b = await bind('Shared', another, config);
  const c = await bind('Independent', another, privateConfig);
  assert.equal(b.shared[0].id, a.id);
  assert.deepEqual(c.shared, []);
  const route = 'projects/' + a.id + '/';
  const file = () => request(route + 'config');
  const originalFile = await file();
  assert.equal(originalFile.text, original);
  const edit = await request(route + 'edit', { method: 'POST', body: {
    binding: originalFile.binding, revision: originalFile.revision, text: original,
    changes: [{ field: 'pre', value: true }, { field: 'formal', value: true }],
  } });
  assert.deepEqual([edit.settings.pre, edit.settings.formal], [true, true]);
  const change = { binding: originalFile.binding, revision: originalFile.revision, text: edit.text };
  const diff = await request(route + 'diff', { method: 'POST', body: change });
  assert.match(diff.patch, /observe/);
  assert.equal(readFileSync(config, 'utf8'), original);
  await request(route + 'config', { method: 'POST', body: { ...change, text: '{"mode":"autonomous"}' }, status: 422 });
  await request(route + 'config', { method: 'POST', body: change });
  assert.equal(readFileSync(privateConfig, 'utf8'), '{"mode":"off"}\n');
  assert.equal((await request('projects/' + b.id + '/config')).text, edit.text);
  const saved = await file();
  const engineStatus = JSON.parse(cli(repo, config, 'status', taskId));
  assert.equal(engineStatus.stages.pre.enabled, true);
  assert.equal(engineStatus.stages.formal.enabled, true);
  const taskBody = { id: taskId, binding: saved.binding, revision: saved.revision };
  await request(route + 'task', { method: 'POST', body: { ...taskBody, change: { role: 'formal', choice: 'off' } } });
  const off = await request(route + 'task', { method: 'POST', body: taskBody });
  assert.equal(off.stages.formal.enabled, false);
  assert.equal(off.stages.formal.source, 'task');
  assert.equal(off.stages.formal.runs, 0);
  assert.ok(off.blockers.includes('REVIEW_REQUIRED'));
  await request(route + 'task', { method: 'POST', body: { ...taskBody, change: { role: 'formal', choice: 'inherit' } } });
  assert.equal((await request(route + 'task', { method: 'POST', body: taskBody })).stages.formal.source, 'config');
  await request('projects/' + b.id + '/task', { method: 'POST', body: taskBody, status: 409 });
  writeFileSync(config, edit.text + '// external change\n');
  await request(route + 'config', { method: 'POST', body: { ...taskBody, text: original }, status: 409 });
  const refreshed = await file();
  const recovery = { revision: refreshed.revision, binding: refreshed.binding, backup: saved.backups[0].id };
  await request(route + 'diff', { method: 'POST', body: recovery });
  await request(route + 'restore', { method: 'POST', body: recovery });
  assert.equal(readFileSync(config, 'utf8'), original);
  assert.equal((await file()).backups.length, 2);
  for (const role of ['pre', 'formal']) {
    assert.equal(cli(repo, config, 'prepare', taskId, '--role', role), 'SKIPPED');
  }
  assert.equal(readdirSync(join(state, taskId)).some(name => name.endsWith('.packet')), false);
  execFileSync('git', ['-C', repo, '-c', 'user.name=Test', '-c', 'user.email=test@example.org',
    'commit', '-q', '--allow-empty', '-m', 'initial']);
  const linked = join(sandbox, 'linked');
  execFileSync('git', ['-C', repo, 'worktree', 'add', '-q', '--detach', linked]);
  const linkedProject = await bind('Linked', linked, config);
  const foreign = cli(another, config, 'init', '--risk', 'R3');
  symlinkSync(join(state, taskId), join(state, '0'.repeat(32)));
  mkdirSync(join(state, '1'.repeat(32)));
  symlinkSync(join(state, taskId, 'state.json'), join(state, '1'.repeat(32), 'state.json'));
  const corrupt = join(state, '2'.repeat(32));
  mkdirSync(corrupt);
  writeFileSync(join(corrupt, 'state.json'), '{');
  // Named pipes would block a reader. Keep both engine artifacts unopened.
  const execution = '3'.repeat(32);
  const log = 'verification-' + execution + '.log';
  execFileSync('mkfifo', [join(state, taskId, execution + '.packet'), join(state, taskId, log)]);
  const storedPath = join(state, taskId, 'state.json');
  const stored = JSON.parse(readFileSync(storedPath));
  stored.reviews.push({ id: execution, role: 'pre', status: 'PASS', previous:null, snapshot:{}, checks:[] });
  stored.verifications = [{ log, outcome:'failed', exit_code:1, command:['git','diff'] }];
  const bytes = JSON.stringify(stored);
  writeFileSync(storedPath, bytes);
  const summary = await request(route + 'history');
  assert.deepEqual(summary.map(row => row.id), [taskId]);
  assert.deepEqual((await request('projects/' + linkedProject.id + '/history')).map(row => row.id), [taskId]);
  await request('projects/' + linkedProject.id, { method: 'DELETE' });
  assert.doesNotMatch(JSON.stringify(summary), new RegExp(foreign));
  const history = await request(route + 'history', { method:'POST', body:{id:taskId} });
  assert.equal(history.reviews[0].status, 'PASS');
  assert.equal(history.reviews[0].current_status, 'INCOMPLETE');
  assert.equal(history.verifications[0].log, log);
  const missing = id => request(route + 'history', { method:'POST', body:{id}, status:404 });
  assert.deepEqual(await missing(foreign), await missing('f'.repeat(32)));
  assert.equal(readFileSync(storedPath,'utf8'),bytes);
  await request('projects/' + a.id, { method: 'DELETE' });
  assert.equal(readFileSync(config, 'utf8'), original);
  assert.equal((await request('projects')).length, 2);
});
