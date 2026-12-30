import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTwoFilesPatch } from 'diff';
import { atomicWrite, digest, fail, read, textOf } from './files.js';
import { applyConfigChange, inspectConfig, safeText, validateShape } from './config.js';
import { detectTools, discover, listHistory, repository, task, validateEngine } from './adapter.js';

const host = '127.0.0.1';
const port = Number(process.env.REVIEWFLOW_PORT || 4173);
const app = fileURLToPath(new URL('..', import.meta.url));
const requestedData = resolve(process.env.REVIEWFLOW_DATA_DIR || join(homedir(), '.local/state/review-flow'));
const stateRoot = join(homedir(), '.local/state/usremote-review');
mkdirSync(requestedData, { recursive: true, mode: 0o700 });
const data = realpathSync(requestedData);
const dataStat = statSync(data);
if (dataStat.mode & 0o077 || dataStat.uid !== process.getuid()) {
  throw new Error('ReviewFlow 数据目录必须由当前用户拥有，权限为 0700。');
}
const indexPath = join(data, 'projects.json');
const backupRoot = join(data, 'backups');
mkdirSync(backupRoot, { mode: 0o700, recursive: true });
const token = randomBytes(32).toString('hex');
const publicFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/mark.svg', ['mark.svg', 'image/svg+xml']],
]);
const distRoot = join(app, 'web', 'dist');
const distIndex = join(distRoot, 'index.html');
const assetTypes = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8', '.json': 'application/json',
  '.woff2': 'font/woff2', '.png': 'image/png', '.ico': 'image/x-icon' };
function serveDist(req, res, path) {
  if (!existsSync(distIndex)) return false;
  // Legacy UI stays reachable under /legacy/.
  if (path.startsWith('/legacy/')) {
    const legacyPath = join(app, 'public', path.replace('/legacy/', '') || 'index.html');
    const legacyResolved = resolve(legacyPath);
    if (legacyResolved.startsWith(join(app, 'public')) && existsSync(legacyResolved) && statSync(legacyResolved).isFile()) {
      res.writeHead(200, { 'Content-Type': assetTypes[extname(legacyResolved)] ?? 'application/octet-stream' });
      res.end(readFileSync(legacyResolved));
      return true;
    }
    return false;
  }
  const relative = path === '/' ? '' : path.replace(/^\/+/, '');
  const target = join(distRoot, relative || 'index.html');
  const resolved = resolve(target);
  if (resolved.startsWith(distRoot) && existsSync(resolved) && statSync(resolved).isFile()) {
    res.writeHead(200, { 'Content-Type': assetTypes[extname(resolved)] ?? 'application/octet-stream' });
    res.end(readFileSync(resolved));
    return true;
  }
  // SPA fallback: serve index.html for client-side routes.
  if (!relative.includes('.') || relative.startsWith('assets/')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(readFileSync(distIndex));
    return true;
  }
  return false;
}

function projects() {
  return existsSync(indexPath) ? JSON.parse(textOf(read(indexPath).bytes)) : [];
}

function saveProjects(items) {
  atomicWrite(indexPath, JSON.stringify(items, null, 2) + '\n');
}

function inputPath(value, label) {
  if (typeof value !== 'string' || value.length > 4096 || !isAbsolute(value)) {
    fail(`${label}必须是本机绝对路径。`);
  }
  try { return realpathSync(value); } catch { fail(`${label}不存在或无法访问。`, 422); }
}

function projectInput(input, id) {
  if (!input || typeof input.name !== 'string' || !input.name.trim() || input.name.length > 120) {
    fail('请输入 1–120 个字符的项目名称。');
  }
  const { root } = repository(inputPath(input.root, '仓库目录'));
  const enginePath = input.enginePath ? inputPath(input.enginePath, '审核引擎') : null;
  const configPath = input.configPath ? inputPath(input.configPath, '配置文件') : null;
  const statePath = input.statePath ? inputPath(input.statePath, '任务状态目录') : null;
  if (configPath) {
    if (!['.json', '.jsonc'].includes(extname(configPath)) ||
        /[/\\](\.pi|\.codex|\.ssh|\.aws|\.gnupg)[/\\]|[/\\](auth|credentials?|secrets?|settings|models)\.jsonc?$/i.test(configPath) ||
        configPath === data || configPath.startsWith(data + '/')) {
      fail('请选择审核引擎使用的 JSON 或 JSONC 文件。');
    }
    safeText(textOf(read(configPath).bytes));
  }
  if (statePath && !statSync(statePath).isDirectory()) fail('任务状态路径必须是目录。');
  return { id, name: input.name.trim(), root, enginePath, configPath, statePath };
}

function viewProject(project, all) {
  let git;
  let binding;
  try {
    if (realpathSync(project.root) !== project.root) fail('仓库路径已改变。');
    git = repository(project.root);
    if (git.root !== project.root) fail('仓库路径已改变。');
    binding = discover(project);
  } catch {
    binding = { configPath: project.configPath, enginePath: project.enginePath, configMode: 'explicit' };
  }
  const shared = binding.configPath ? all.filter(other => other.id !== project.id &&
    discover(other).configPath === binding.configPath).map(({ id, name }) => ({ id, name })) : [];
  return { ...project, branch: git?.branch || null, remote: git?.remote || '',
    detectedEnginePath: binding.enginePath, actualConfig: binding.configPath,
    configMode: binding.configMode, shared,
    compatibility: !git ? 'missing' : !binding.engine ? 'unsupported' :
      binding.configPath ? 'ready' : 'unbound',
    engineVersion: binding.engine ? 'PR #22 · 3c5f7a2' : null,
  };
}

function bindingFor(project) {
  if (realpathSync(project.root) !== project.root || repository(project.root).root !== project.root) {
    fail('项目目录已改变，请重新关联。', 409);
  }
  const binding = discover(project);
  if (!binding.engine) fail('未检测到已验证的审核 CLI 版本。', 422);
  if (!binding.configPath) fail('请先关联审核 CLI 实际使用的配置文件。', 422);
  return binding;
}

function configFile(binding) {
  const current = read(binding.configPath);
  return { ...current, jsonc: extname(binding.configPath) === '.jsonc',
    text: safeText(textOf(current.bytes)) };
}

function backupFolder(binding) {
  return join(backupRoot, digest(binding.configPath));
}

function backups(binding) {
  const folder = backupFolder(binding);
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter(name => /^\d{13}-[a-f0-9-]{36}$/.test(name)).sort().reverse()
    .map(id => ({ id, createdAt: new Date(Number(id.slice(0, 13))).toISOString() }));
}

function backup(binding, id) {
  if (typeof id !== 'string' || !/^\d{13}-[a-f0-9-]{36}$/.test(id)) fail('备份 ID 无效。');
  const path = join(backupFolder(binding), id);
  if (!existsSync(path)) fail('备份不存在。', 404);
  return safeText(textOf(read(path).bytes));
}

function checkedText(binding, file, text) {
  validateShape(text, file.jsonc);
  validateEngine(binding.engine, text, file.jsonc);
}

function checkRevision(file, body) {
  if (typeof body.binding !== 'string' || body.binding !== file.binding) {
    fail('配置绑定已改变，请重新加载后检查差异。', 409);
  }
  if (file.revision !== body.revision) fail('配置已被外部修改，请重新加载后检查差异。', 409);
}

function commit(binding, current, text) {
  const { configPath } = binding;
  if (text === current.text) return current.revision;
  const folder = backupFolder(binding);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  atomicWrite(join(folder, Date.now() + '-' + randomUUID()), current.bytes);
  const bytes = Buffer.from(text, 'utf8');
  atomicWrite(configPath, bytes, { mode: current.mode, check() {
    if (read(configPath).revision !== current.revision) fail('保存期间配置已变化，请重新加载。', 409);
  } });
  return digest(bytes);
}

async function bodyOf(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) fail('请求格式无效。', 415);
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > 4 * 1024 * 1024) fail('请求过大。', 413);
    parts.push(part);
  }
  try {
    const value = JSON.parse(Buffer.concat(parts).toString('utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {
    // Send the same message for syntax errors and invalid JSON values.
  }
  fail('请求必须是 JSON 对象。');
}

async function api(path, method, body) {
  const all = projects();
  if (path === '/api/projects') {
    if (method === 'GET') return all.map(project => viewProject(project, all));
    if (method === 'POST') {
      const project = projectInput(body, randomUUID());
      saveProjects([...all, project]);
      return viewProject(project, all);
    }
  }
  const match = /^\/api\/projects\/([a-f0-9-]{36})(?:\/([a-z-]+))?$/.exec(path);
  if (!match) fail('接口不存在。', 404);
  const [, id, action] = match;
  const project = all.find(item => item.id === id);
  if (!project) fail('项目不存在。', 404);
  if (!action && method === 'PUT') {
    const updated = projectInput(body, id);
    saveProjects(all.map(item => item.id === id ? updated : item));
    return viewProject(updated, all);
  }
  if (!action && method === 'DELETE') {
    saveProjects(all.filter(item => item.id !== id));
    return { removed: true };
  }

  const binding = bindingFor(project);
  const file = configFile(binding);
  file.binding = digest(binding.configPath);
  if (action === 'config' && method === 'GET') {
    let settings = null;
    let warning = null;
    try {
      settings = inspectConfig(file.text, file.jsonc);
      checkedText(binding, file, file.text);
    } catch (error) {
      if (!error.status) throw error;
      warning = error.message;
      settings = null;
    }
    return { text: file.text, revision: file.revision, binding: file.binding, jsonc: file.jsonc, settings,
      warning, backups: backups(binding) };
  }
  if (action === 'tools' && method === 'GET') {
    validateShape(file.text, file.jsonc);
    return detectTools(inspectConfig(file.text, file.jsonc).tools, data);
  }
  if (action === 'edit' && method === 'POST') {
    checkRevision(file, body);
    if (!Array.isArray(body.changes) || !body.changes.length || body.changes.length > 10 ||
        typeof body.text !== 'string') fail('缺少配置编辑内容。');
    let text = body.text;
    for (const change of body.changes) {
      if (typeof change?.field !== 'string' || !Object.hasOwn(change, 'value')) fail('配置编辑项无效。');
      text = applyConfigChange(text, file.jsonc, change.field, change.value);
    }
    checkedText(binding, file, text);
    return { text, settings: inspectConfig(text, file.jsonc) };
  }
  if (['diff', 'config', 'restore'].includes(action) && method === 'POST') {
    checkRevision(file, body);
    const text = body.backup !== undefined ? backup(binding, body.backup) : body.text;
    checkedText(binding, file, text);
    if (action === 'diff') {
      const patch = text === file.text ? '' : createTwoFilesPatch('当前文件', '待写入版本', file.text, text,
        '', '', { timeout: 1200, maxEditLength: 20000 });
      if (patch === undefined) fail('差异过大，无法在页面内预览。', 422);
      return { patch };
    }
    if ((action === 'restore') !== (body.backup !== undefined)) fail('请求类型无效。');
    return { revision: commit(binding, file, text) };
  }
  if (action === 'history' && method === 'GET') return listHistory(project, binding, stateRoot);
  if (action === 'history' && method === 'POST') {
    try { return await task(project, binding, body.id, null, stateRoot); }
    catch (error) {
      if (error.status === 409) fail('任务不存在，或其状态路径不可用。', 404);
      throw error;
    }
  }
  if (action === 'task' && method === 'POST') {
    checkRevision(file, body);
    checkedText(binding, file, file.text);
    return task(project, binding, body.id, body.change, stateRoot);
  }
  fail('接口不存在。', 404);
}

const server = createServer(async (req, res) => {
  const origin = `http://${host}:${server.address().port}`;
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  const json = (value, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(value));
  };
  try {
    if (req.headers.host !== new URL(origin).host) fail('请求地址无效。', 403);
    if (req.headers.origin && req.headers.origin !== origin) fail('跨站请求被拒绝。', 403);
    if (req.headers['sec-fetch-site'] === 'cross-site') fail('跨站请求被拒绝。', 403);
    const path = new URL(req.url, origin).pathname;
    if (req.method === 'GET' && path !== '/api/session' && !path.startsWith('/api/') && serveDist(req, res, path)) return;
    if (req.method === 'GET' && publicFiles.has(path)) {
      const [filename, type] = publicFiles.get(path);
      const bytes = read(join(app, 'public', filename), 1024 * 1024).bytes;
      res.writeHead(200, { 'Content-Type': type });
      res.end(bytes);
      return;
    }
    if (path === '/api/session' && req.method === 'GET') return json({ token });
    if (req.headers['x-reviewflow-token'] !== token) fail('本地会话无效，请刷新页面。', 403);
    if (req.method !== 'GET' && req.headers.origin !== origin) fail('请求来源无效。', 403);
    const body = ['POST', 'PUT'].includes(req.method) ? await bodyOf(req) : {};
    json(await api(path, req.method, body));
  } catch (error) {
    const message = error.status ? error.message :
      error.code === 'ENOENT' ? '文件或目录已移动，请检查项目绑定。' :
      '本地操作失败，请检查文件和目录权限。';
    json({ error: message }, error.status || (error.code === 'ENOENT' ? 404 : 500));
  }
});

server.listen(port, host, () => {
  console.log(`ReviewFlow  http://${host}:${server.address().port}`);
});
