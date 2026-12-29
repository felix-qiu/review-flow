import { modify, applyEdits, parseTree, getNodeValue, printParseErrorCode } from 'jsonc-parser';
import { fail } from './files.js';

export const roles = ['pre', 'formal', 'verifier'];
export const tools = ['codex', 'pi', 'agv'];
const credential = /api[_ -]?key|password|access[_ -]?token|client[_ -]?secret|private[_ -]?key|authorization|bearer\s+\S|(?:^|[^\w])sk-[\w-]{16,}|gh[pousr]_[\w]{16,}|github_pat_|\bAKIA[A-Z0-9]{16}\b|https?:\/\/[^/\s@]+@/i;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (value, key) => Object.hasOwn(value, key);
const toolFields = ['enabled', 'path', 'provider', 'model', 'effort', 'timeout', 'version', 'isolation_evidence'];
const rootFields = ['pre_pr_review', 'formal_review', 'mode', 'enabled', 'max_review_runs',
  'max_fix_rounds', 'formal_rounds', 'roles', 'tools'];

export function safeText(text) {
  if (credential.test(text)) fail('文件中可能包含认证信息，请在本地清理后重新加载。', 422);
  return text;
}

export function parseConfig(text, jsonc) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > 512 * 1024) fail('配置文本无效或过大。');
  safeText(text);
  const errors = [];
  const tree = parseTree(text, errors, { disallowComments: !jsonc });
  if (errors.length) {
    const { error, offset } = errors[0];
    const line = text.slice(0, offset).split(/\r\n|\n|\r/).length;
    fail(`配置语法错误（第 ${line} 行，${printParseErrorCode(error)}）。`, 422);
  }
  if (tree?.type !== 'object') fail('配置根节点必须为对象。', 422);
  const stack = [tree];
  while (stack.length) {
    const node = stack.pop();
    if (node.type === 'string') safeText(node.value);
    if (node.type === 'object') {
      const keys = node.children.map(property => property.children[0].value);
      if (new Set(keys).size !== keys.length) fail('配置包含重复字段。', 422);
      if (keys.some(key => ['__proto__', 'prototype', 'constructor'].includes(key))) {
        fail('配置包含不支持的字段。', 422);
      }
    }
    stack.push(...(node.children || []));
  }
  return getNodeValue(tree);
}

export function inspectConfig(text, jsonc) {
  const raw = parseConfig(text, jsonc);
  const pre = raw.pre_pr_review || {};
  const formal = raw.formal_review || {};
  return {
    pre: pre.enabled ?? raw.enabled ?? (raw.mode === 'observe'),
    formal: formal.enabled ?? false,
    preRuns: pre.max_review_runs ?? raw.max_review_runs ?? 1,
    fixRounds: pre.max_fix_rounds ?? raw.max_fix_rounds ?? 3,
    formalRounds: formal.max_rounds ?? raw.formal_rounds ?? 3,
    roles: Object.fromEntries(roles.map(role => [role, raw.roles?.[role] || []])),
    tools: Object.fromEntries(tools.map(tool => [tool, raw.tools?.[tool] || {}])),
  };
}

function keys(value, allowed, name) {
  if (!object(value) || Object.keys(value).some(key => !allowed.includes(key))) {
    fail(`${name} 包含当前引擎不支持的设置。`, 422);
  }
}

export function validateShape(text, jsonc) {
  const raw = parseConfig(text, jsonc);
  keys(raw, rootFields, '配置');
  keys(raw.pre_pr_review ?? {}, ['enabled', 'max_review_runs', 'max_fix_rounds'], '前审设置');
  keys(raw.formal_review ?? {}, ['enabled', 'max_rounds'], '正式审核设置');
  for (const flag of [raw.enabled, raw.pre_pr_review?.enabled, raw.formal_review?.enabled]) {
    if (flag !== undefined && typeof flag !== 'boolean') fail('审核开关必须为布尔值。', 422);
  }
  if (own(raw, 'mode') && !['off', 'observe'].includes(raw.mode)) fail('mode 只支持 off 或 observe。', 422);
  for (const [value, min, max] of [
    [raw.max_review_runs, 0, 1], [raw.pre_pr_review?.max_review_runs, 0, 1],
    [raw.max_fix_rounds, 0, 3], [raw.pre_pr_review?.max_fix_rounds, 0, 3],
    [raw.formal_rounds, 3, 3], [raw.formal_review?.max_rounds, 3, 3],
  ]) {
    if (value !== undefined && (!Number.isInteger(value) || value < min || value > max)) {
      fail(`审核轮次必须为 ${min === max ? min : min + '–' + max}。`, 422);
    }
  }
  keys(raw.roles ?? {}, roles, '角色');
  for (const list of Object.values(raw.roles || {})) {
    if (!Array.isArray(list) || list.some(item => !tools.includes(item))) {
      fail('角色必须使用受支持的候选工具列表。', 422);
    }
  }
  keys(raw.tools ?? {}, tools, '工具');
  for (const [name, settings] of Object.entries(raw.tools || {})) {
    keys(settings, toolFields, name);
    for (const [key, value] of Object.entries(settings)) {
      if (key === 'enabled' && typeof value === 'boolean') continue;
      if (key === 'timeout' && Number.isSafeInteger(value) && value > 0) continue;
      if (key === 'path' && typeof value === 'string' && value.trim()) continue;
      if (!['enabled', 'timeout', 'path'].includes(key) &&
          (value === null || typeof value === 'string')) continue;
      fail(`${name} 的 ${key} 值无效。`, 422);
    }
    if (settings.enabled) {
      if (name === 'pi' && (!settings.model || settings.model.includes('/'))) {
        fail('Pi 需要 Provider 下的 Model ID。', 422);
      }
      if (name === 'codex' && settings.provider && settings.provider !== 'openai') {
        fail('当前 Codex 适配器沿用 OpenAI Provider。', 422);
      }
    }
  }
}

export function applyConfigChange(text, jsonc, field, value) {
  const raw = parseConfig(text, jsonc);
  const formattingOptions = {
    insertSpaces: !/^\t+["}]/m.test(text),
    tabSize: text.match(/^([ ]+)"/m)?.[1].length || 2,
    eol: text.includes('\r\n') ? '\r\n' : '\n',
  };
  const paths = [];
  const preFields = { pre: 'enabled', preRuns: 'max_review_runs', fixRounds: 'max_fix_rounds' };
  if (own(preFields, field)) {
    const key = preFields[field];
    const legacy = own(raw, key) || (!own(raw, 'pre_pr_review') && own(raw, 'mode'));
    if (own(raw, 'pre_pr_review') || !legacy) paths.push(['pre_pr_review', key]);
    if (own(raw, key) || (legacy && field !== 'pre')) paths.push([key]);
    if (field === 'pre' && own(raw, 'mode')) {
      text = applyEdits(text, modify(text, ['mode'], value ? 'observe' : 'off', { formattingOptions }));
    }
  } else if (field === 'formal') {
    paths.push(['formal_review', 'enabled']);
  } else {
    const [group, name, key, extra] = field.split('.');
    if (!extra && group === 'roles' && roles.includes(name) && !key) paths.push([group, name]);
    else if (!extra && group === 'tools' && tools.includes(name) && toolFields.includes(key)) {
      paths.push([group, name, key]);
    } else fail('未知配置项。');
  }
  for (const path of paths) {
    text = applyEdits(text, modify(text, path, value, { formattingOptions }));
  }
  validateShape(text, jsonc);
  return text;
}
