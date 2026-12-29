import { execFile, spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, opendirSync, lstatSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, isAbsolute, join, resolve } from 'node:path';
import { fail, read } from './files.js';
import { historyDetail } from './history.js';
import { safeText } from './config.js';

const enginePin = '5ba656cd2343b5e0545587fa66fd198788ef9035125f91394b84fc3137c26f37';
const wrapperPin = '95fb5dc6fe1dfa0fa3de66ceed701f2acf17522e341ac23dad82096c53ea2bed';
const launcher = `
import json, sys, tempfile
from pathlib import Path
request = json.load(sys.stdin)
scope = {'__name__': 'reviewflow_cli'}
exec(compile(request['engine'], '<verified review.py>', 'exec'), scope)
if request['action'] == 'validate':
    try:
        with tempfile.TemporaryDirectory(prefix='review-flow-') as folder:
            path = Path(folder) / ('config.jsonc' if request['jsonc'] else 'config.json')
            path.write_bytes(request['text'].encode('utf-8'))
            scope['config'](path)
    except Exception as error:
        print(json.dumps(str(error)))
        sys.exit(2)
else:
    sys.argv = ['review.py', *request['args']]
    if request['action'] == 'status':
        import contextlib, io
        with contextlib.redirect_stdout(io.StringIO()) as output:
            result = scope['main']()
        if not result:
            state = json.loads(output.getvalue())
            for verification in state.get('verifications', []):
                try:
                    verification['evidence_version'] = scope['evidence_version'](verification['snapshot'])
                except (KeyError, TypeError):
                    pass
            print(json.dumps(state))
        sys.exit(result)
    sys.exit(scope['main']())
`;

const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
Object.assign(env, {
  GIT_TERMINAL_PROMPT: '0',
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: 'core.fsmonitor',
  GIT_CONFIG_VALUE_0: 'false',
});

function run(program, args, options = {}) {
  return spawnSync(program, args, {
    encoding: 'utf8', timeout: 8000, maxBuffer: 2 * 1024 * 1024, env, ...options,
  });
}

function git(path, ...args) {
  const result = run('git', ['-C', path, ...args], { cwd: homedir() });
  return result.status === 0 ? result.stdout.trimEnd() : null;
}

export function repository(path) {
  const root = git(path, 'rev-parse', '--show-toplevel');
  if (!root) fail('所选路径不是可访问的本地 Git 仓库。', 422);
  const canonical = realpathSync(root);
  const branch = git(canonical, 'symbolic-ref', '--short', '-q', 'HEAD');
  const commit = git(canonical, 'rev-parse', '--short', 'HEAD');
  const remote = git(canonical, 'config', '--get', 'remote.origin.url');
  let displayRemote = remote || '';
  if (/^\w+:\/\//.test(displayRemote)) {
    try {
      const url = new URL(displayRemote);
      url.username = '';
      url.password = '';
      url.search = '';
      url.hash = '';
      displayRemote = url.toString();
    } catch {
      displayRemote = '';
    }
  }
  try { safeText(displayRemote); } catch { displayRemote = ''; }
  return { root: canonical, branch: branch || (commit ? 'HEAD @ ' + commit : '无提交'),
    remote: displayRemote };
}

export function inspectEngine(path) {
  if (!path) return null;
  try {
    const engine = read(path);
    return engine.revision === enginePin ? engine.bytes.toString('utf8') : null;
  } catch {
    return null;
  }
}

export function discover(project) {
  const enginePath = project.enginePath || join(project.root, 'tools/pr-ai-review/scripts/review.py');
  const engine = inspectEngine(enginePath);
  let configPath = project.configPath;
  let configMode = 'explicit';
  if (!configPath && engine && !project.enginePath) {
    try {
      const wrapper = read(join(project.root, 'tools/pr-ai-review/scripts/agent-review'));
      if (wrapper.revision === wrapperPin) {
        const preferred = join(homedir(), '.config/usremote-review/agent.jsonc');
        const legacy = preferred.slice(0, -1);
        const selected = existsSync(preferred) ? preferred : existsSync(legacy) ? legacy : null;
        if (selected && realpathSync(selected) === selected) configPath = selected;
        configMode = 'wrapper';
      }
    } catch {
      // A custom or missing wrapper requires an explicit --config binding.
    }
  }
  return { enginePath, engine, configPath: configPath || null, configMode };
}

function callEngine(engine, request, cwd = homedir()) {
  const result = run('python3', ['-I', '-B', '-c', launcher], {
    cwd, input: JSON.stringify({ engine, ...request }),
  });
  if (result.error || result.signal) fail('审核适配器无法运行或超时，请检查 Python 3 和本地 CLI。', 503);
  return result;
}

export function validateEngine(engine, text, jsonc) {
  const result = callEngine(engine, { action: 'validate', text, jsonc });
  if (result.status === 0) return;
  let diagnostic = '';
  try {
    diagnostic = safeText(JSON.parse(result.stdout));
  } catch {
    // Never return arbitrary process output.
  }
  if (typeof diagnostic !== 'string' || diagnostic.length > 250 ||
      !/^(Conflicting |Invalid |Use formal|Unknown |Unsupported |Expected |Formal soft |Pi needs |Extra data|Expecting )/.test(diagnostic)) {
    diagnostic = '审核 CLI 拒绝了这份配置。';
  }
  fail(diagnostic, 422);
}

function callStatus(engine, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = execFile('python3', ['-I', '-B', '-c', launcher], {
      cwd, env, timeout: 8000, maxBuffer: 16 * 1024 * 1024,
    }, (error, stdout, stderr) => {
      if (error && !Number.isInteger(error.code)) {
        reject(Object.assign(new Error('审核状态读取失败或超时。'), { status: 503 }));
      } else resolve({ status: error?.code || 0, stdout, stderr });
    });
    child.stdin.on('error', reject);
    child.stdin.end(JSON.stringify({ engine, args, action: 'status' }));
  });
}

export async function task(project, binding, id, change, stateRoot) {
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) fail('任务 ID 必须是 32 位小写十六进制字符。');
  const root = project.statePath || stateRoot;
  let stored;
  try {
    if (realpathSync(root) !== root || realpathSync(join(root, id)) !== join(root, id)) {
      fail('任务状态路径已改变。');
    }
    stored = JSON.parse(read(join(root, id, 'state.json'), 2 * 1024 * 1024).bytes);
    if (stored.id !== id || stored.version !== 1) fail('任务无效。');
    const lock = join(root, id, 'lock');
    const lockStat = lstatSync(lock, { throwIfNoEntry: false });
    if (lockStat && (!lockStat.isFile() || lockStat.nlink !== 1)) fail('任务锁无效。');
  } catch {
    fail('任务不存在，或其状态路径不可用。', 404);
  }
  if (stored.repository !== git(project.root, 'rev-parse', '--path-format=absolute', '--git-common-dir')) {
    fail('任务状态不可用。', 409);
  }
  const args = ['--repo', project.root, '--state-dir', root, '--config', binding.configPath];
  if (change) {
    const { role, choice } = change;
    if (!['pre', 'formal'].includes(role) || !['on', 'off', 'inherit'].includes(choice)) {
      fail('任务覆盖值无效。');
    }
    args.push('switch', id, role, choice);
  } else {
    args.push('status', id);
  }
  const result = change ? callEngine(binding.engine, { action: 'task', args }, project.root) :
    await callStatus(binding.engine, args, project.root);
  if (result.status !== 0) {
    if (result.stderr.includes('Task belongs to another repository')) fail('该任务属于另一个仓库。', 409);
    fail('审核 CLI 无法读取或修改这项任务，请检查引擎任务状态和配置。', 422);
  }
  let state;
  try { state = JSON.parse(result.stdout); } catch { fail('审核 CLI 返回了无效状态。', 502); }
  if (change) return { updated: true };
  return historyDetail(state);
}

export async function listHistory(project, binding, stateRoot) {
  const root = project.statePath || stateRoot;
  const identity = git(project.root, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  if (!identity || !existsSync(root)) return [];
  if (realpathSync(root) !== root) fail('任务目录不可用。', 422);
  const directory = opendirSync(root);
  const tasks = [];
  try {
    for (let i = 0; i < 256; i++) {
      const entry = directory.readSync();
      if (!entry) break;
      if (!entry.isDirectory() || !/^[a-f0-9]{32}$/.test(entry.name)) continue;
      try {
        const file = join(root, entry.name, 'state.json');
        const raw = JSON.parse(read(file, 2 * 1024 * 1024).bytes);
        if (raw.repository !== identity || raw.id !== entry.name || raw.version !== 1) continue;
        const detail = await task(project, binding, entry.name, null, stateRoot);
        const { id, pr, risk, stages, blockers, halt, handoff, reviews, events } = detail;
        tasks.push({ id, pr, risk, stages, blockers, halt, handoff, rounds: reviews.filter(r => r.attempt).length,
          openFindings: reviews.flatMap(r => r.findings).filter(f => !f.confirms &&
            (f.recheckRequired || !['verified','false_positive'].includes(f.state))).length,
          latestError: events.findLast(e => e.error)?.error ?? reviews.findLast(r => r.last_failure)?.last_failure ?? null,
          updatedAt: typeof events.at(-1)?.time === 'string' ? events.at(-1).time : statSync(file).mtime.toISOString() });
      } catch { /* Ignore unreadable or inconsistent engine tasks. */ }
    }
  } finally { directory.closeSync(); }
  return tasks.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function executable(command) {
  const paths = isAbsolute(command) ? [command] :
    /^[\w.-]+$/.test(command) ? (process.env.PATH || '').split(delimiter)
      .filter(isAbsolute).map(path => resolve(path, command)) : [];
  return paths.find(path => {
    try {
      accessSync(path, constants.X_OK);
      return statSync(path).isFile();
    } catch { return false; }
  });
}

export function detectTools(settings, cwd) {
  return ['codex', 'pi', 'agv'].map(name => {
    const spec = settings[name];
    const expected = name === 'agv' ? null : executable(name);
    const path = name === 'agv' ? null : executable(spec.path || name) || null;
    const evidence = spec.isolation_evidence;
    let evidenceExists = null;
    if (typeof evidence === 'string' && isAbsolute(evidence)) {
      try { evidenceExists = statSync(evidence).isFile(); } catch { evidenceExists = false; }
    }
    let version = null;
    if (path && expected && realpathSync(path) === realpathSync(expected)) {
      const flags = name === 'pi' ? ['--offline', '--no-extensions', '--no-skills', '--no-mcp',
        '--no-context-files', '--no-approve'] : [];
      const result = run(expected, [...flags, '--version'], { cwd });
      const value = (result.stdout || '').trim();
      if (result.status === 0 && /^[\w. +()-]{1,100}$/.test(value)) version = value;
    }
    return { name, path, version, evidenceExists, evidenceConfigured: Boolean(evidence),
      complete: Boolean(spec.provider && evidence &&
        (name === 'agv' ? spec.model && spec.version : path && (name !== 'pi' || spec.model))) };
  });
}
