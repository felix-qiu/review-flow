const $ = selector => document.querySelector(selector);
const root = $('#app');
const dialog = $('#dialog');
const icons = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  folder: '<path d="M3 6h7l2 2h9v11H3z"/>',
  flow: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="7" r="2"/><path d="M6 7v10m0-3c0-7 12-2 12-5"/>',
  roles: '<circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2"/>',
  tools: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m7 9 3 3-3 3m6 0h4"/>',
  tasks: '<path d="M9 5h-3v16h12V5h-3m-6 0V3h6v2H9Zm0 8 2 2 4-4"/>',
  history: '<path d="M4 12a8 8 0 1 0 3-6L3 9m0-5v5h5m4-2v5l3 2"/>',
  config: '<path d="M8 4H6v6l-2 2 2 2v6h2m8-16h2v6l2 2-2 2v6h-2m-6-8h4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m10 3-1 3-3 1-3-1-1 4 3 2v2l-2 2 2 4 3-1 2 1 1 3 4-1 1-3 2-1 3 1 2-4-3-2v-2l2-2-2-4-3 1-2-1-1-3z" transform="translate(1.2 1) scale(.9)"/>',
  code: '<path d="m8 7-5 5 5 5m8-10 5 5-5 5m-3-13-2 16"/>',
  shield: '<path d="M12 3 4 6v5c0 5 3 8 8 10 5-2 8-5 8-10V6z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  moon: '<path d="M21 13A9 9 0 0 1 11 3 9 9 0 1 0 21 13Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19m0-14-1.5 1.5m-11 11L5 19"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
};
const pages = {
  overview: ['概览', '查看项目接入情况与审核流程。', 'grid'],
  projects: ['项目管理', '关联本地 Git 仓库和审核 CLI 使用的配置文件。', 'folder'],
  workflow: ['审核流程', '配置 PR 前独立审核和 PR 后正式审核。', 'flow'],
  roles: ['角色配置', '为审核和验证角色配置有序的候选工具。', 'roles'],
  tools: ['工具配置', '管理 Codex、Pi 和 Antigravity 的接入参数。', 'tools'],
  tasks: ['任务管理', '查询已有任务并管理任务级审核覆盖。', 'tasks'],
  history: ['审核记录', '按项目查看审核执行、Finding 和异常记录。', 'history'],
  config: ['配置文件', '编辑真实 JSON / JSONC 文件，预览差异与恢复备份。', 'config'],
  settings: ['系统设置', '管理本地工作台的显示偏好。', 'settings'],
};
const names = { pre: 'PR 前审核', formal: 'PR 后正式审核', verifier: 'Verifier',
  codex: 'Codex', pi: 'Pi', agv: 'Antigravity' };
const status = { ready: ['已绑定', 'green'], unbound: ['待绑定配置', 'orange'],
  unsupported: ['未接入', 'orange'], missing: ['仓库不可用', 'orange'] };
const defaultSettings = { pre: false, formal: false, preRuns: 1, fixRounds: 3,
  formalRounds: 3, roles: { pre: [], formal: [], verifier: [] }, tools: {} };
const state = { projectId: localStorage.getItem('rf-project'), projects: [], config: null, draft: '',
  page: 'overview', notice: null, task: null, taskId: '', detection: null, risk: 'R1', busy: false };

const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const icon = key => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[key] || ''}</svg>`;
const badge = (label, tone = '') => `<span class="badge ${tone}">${escape(label)}</span>`;
const button = (action, text, style = '', image = '', extra = '') =>
  `<button type="button" class="button ${style}" data-action="${action}" ${extra}>${image ? icon(image) : ''}${escape(text)}</button>`;
const project = () => state.projects.find(item => item.id === state.projectId);
const dirty = () => Boolean(state.config && state.draft !== state.config.text);
const settings = () => {
  if (state.config && state.draft === state.config.formText) return state.config.formSettings;
  if (!dirty()) return state.config?.settings;
  return null;
};

let token;
async function api(path, method = 'GET', body) {
  const response = await fetch('/api/' + path, { method, headers: {
    'X-ReviewFlow-Token': token || '', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
  }, body: body === undefined ? undefined : JSON.stringify(body) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || '本地请求失败。');
  return result;
}
const endpoint = path => `projects/${state.projectId}/${path}`;
const baseline = () => ({ revision: state.config.revision, binding: state.config.binding });

function announce(text, kind = '') {
  state.notice = { text, kind };
  $('#announcement').textContent = text;
}

function setTheme(value) {
  document.documentElement.dataset.theme = value;
  localStorage.setItem('rf-theme', value);
}

function page(value) {
  state.page = value;
  history.replaceState(null, '', '#' + value);
  render();
}

function render() {
  const active = project();
  const theme = document.documentElement.dataset.theme;
  const [title, description] = pages[state.page];
  const link = key => `<button type="button" class="nav-button" data-action="nav" data-page="${key}"
    ${state.page === key ? 'aria-current="page"' : ''}>${icon(pages[key][2])}${pages[key][0]}</button>`;
  const pending = dirty();
  const projectActions = state.page === 'projects' || (!active && state.page === 'overview');
  root.innerHTML = `<div class="shell">
    <aside class="sidebar">
      <div class="brand"><img src="/mark.svg" alt="">ReviewFlow</div>
      <nav aria-label="主导航">
        <div class="nav-group">工作台</div>${['overview', 'projects', 'workflow', 'roles', 'tools', 'tasks', 'history'].map(link).join('')}
        <div class="nav-group">管理</div>${['config', 'settings'].map(link).join('')}
      </nav>
      <div class="sidebar-foot"><span class="dot"></span>本地工作台</div>
    </aside>
    <div>
      <header class="topbar">
        <div class="breadcrumb">${icon('folder')} 工作台 ${icon('chevron')} <strong>${title}</strong></div>
        <div class="actions">
          <select id="project-select" aria-label="当前项目" ${state.busy ? 'disabled' : ''}>
            ${active ? '' : '<option value="">选择项目</option>'}
            ${state.projects.map(item => `<option value="${item.id}" ${item.id === state.projectId ? 'selected' : ''}>${escape(item.name)}</option>`).join('')}
          </select>
          ${button('theme', '', 'icon', theme === 'dark' ? 'sun' : 'moon', 'aria-label="切换主题"')}
        </div>
      </header>
      <main id="main" aria-busy="${state.busy}">
        <div class="heading"><div><h1>${title}</h1><p>${description}</p></div><div class="actions">
          <span id="dirty-tag" ${pending ? '' : 'hidden'}>${badge('未保存', 'orange')}</span>
          ${projectActions ? button('project-add', '添加项目', 'primary', 'plus') : ''}
          ${state.config ? button('reload', '重新加载') : ''}
          ${state.config ? button('preview', '预览并保存', 'primary', '', `id="save-draft" ${pending && !state.busy ? '' : 'disabled'}`) : ''}
        </div></div>
        ${state.notice ? `<div class="notice pill-note ${state.notice.kind}" role="${state.notice.kind === 'error' ? 'alert' : 'status'}">${escape(state.notice.text)}</div>` : ''}
        ${content(active)}
      </main>
    </div>
  </div>`;
  if ($('#config-source')) $('#config-source').value = state.draft;
}

function content(active) {
  if (state.page === 'overview') return overview(active);
  if (state.page === 'projects') return projectList();
  if (state.page === 'settings') return `<section class="panel"><div class="panel-head"><h2>外观</h2></div>
    <label>主题<select id="theme-choice"><option value="light">浅色</option><option value="dark"
      ${document.documentElement.dataset.theme === 'dark' ? 'selected' : ''}>深色</option></select></label>
    <div class="row"><strong>界面语言</strong><span>简体中文</span></div></section>`;
  if (!active) return emptyProject();
  if (!state.config) return `<section class="panel stack"><h2>${escape(active.name)}</h2>${projectDetails(active)}
    <div class="pill-note warning">需要项目关联已验证的审核 CLI 和实际配置。</div>
    <div>${button('project-edit', '编辑绑定', 'primary', '', `data-id="${active.id}"`)}</div></section>`;
  if (state.page === 'config') return configuration(active);
  if (state.page === 'history') return historyPage();
  if (state.page === 'tasks') return tasks();
  const spec = settings();
  if (!spec) return `<section class="panel stack"><h2>配置表单待校验</h2>
    <p>${escape(state.config.warning || '原始配置有待保存的修改。保存后可继续使用表单。')}</p>
    <div>${button('nav', '打开配置文件', 'primary', '', 'data-page="config"')}</div></section>`;
  if (state.page === 'workflow') return workflow(spec);
  if (state.page === 'roles') return rolesPage(spec);
  return toolsPage(spec);
}

function emptyProject() {
  return `<section class="panel empty"><div class="glyph">${icon('folder')}</div>
    <h2>关联第一个 Git 项目</h2><p>填写仓库的本地绝对路径，即可检查分支、审核工具和配置绑定。</p>
    ${button('project-add', '添加项目', 'primary', 'plus')}</section>`;
}

function overview(active) {
  const spec = settings();
  const stats = [
    ['folder', '已关联项目', state.projects.length, active?.name || '添加 Git 仓库'],
    ['flow', '已开启审核阶段', spec ? Number(spec.pre) + Number(spec.formal) + ' / 2' : '—',
      spec ? '按当前项目配置预览' : '等待有效配置'],
    ['config', '配置接入', active ? status[active.compatibility][0] : '待关联',
      active?.engineVersion || '等待检测审核 CLI'],
  ];
  return `<div class="stats">${stats.map(([image, label, value, detail]) => `<section class="panel stat">
    <div class="stat-label">${icon(image)}${label}</div><strong>${escape(value)}</strong><small>${escape(detail)}</small></section>`).join('')}</div>
    <div class="overview"><div class="stack">${active ? `<section class="panel">
      <div class="panel-head"><h2>${escape(active.name)}</h2>${badge(...status[active.compatibility])}</div>
      ${projectDetails(active)}<div class="row">${button('nav', '管理项目', '', 'arrow', 'data-page="projects"')}
      ${button('nav', '编辑审核流程', '', 'flow', 'data-page="workflow"')}</div></section>` : emptyProject()}
      <section class="panel"><div class="panel-head"><h2>合并门禁</h2>${icon('shield')}</div>
      <p class="muted">审核开关只控制审核是否执行。正式审核关闭时，现有 REVIEW_REQUIRED 仍可能阻塞合并。CI、Quality Gate 和 Owner 审批以原系统为准。</p></section></div>
      ${flowPreview(spec || defaultSettings, !spec)}
    </div>`;
}

function flowPreview(spec, example = false) {
  const roleText = role => spec.roles[role].map(tool => names[tool]).join(' → ') || '未配置候选工具';
  const stages = [
    ['code', '开发与快速验证', 'Developer 开发并执行本地快速验证'],
    ['shield', names.pre, spec.pre ? `${roleText('pre')} · 最多 ${spec.preRuns} 次审核，${spec.fixRounds} 轮修复` : '按配置跳过本阶段', spec.pre],
    ['tasks', '全量验证与 Draft PR', '本地全量验证 → Commit → Push → Draft PR'],
    ['shield', names.formal, spec.formal ? `${roleText('formal')} · 软上限 ${spec.formalRounds} 轮` : '按配置跳过本阶段', spec.formal],
    ['roles', '必要的 Verifier', roleText('verifier')],
    ['flow', 'CI 与 Quality Gate', 'CI 可与独立审核并行执行'],
    ['shield', 'Owner 审批与合并', '满足仓库现有门禁后进入审批与合并'],
  ];
  return `<section class="panel"><div class="panel-head"><div><h2>流程预览</h2><p>仅展示流程依赖和候选工具</p></div>
    ${badge(example ? '默认示例' : '流程模拟', 'indigo')}</div><ol class="flow">
    ${stages.map(([image, title, detail, enabled]) => `<li><div class="flow-icon ${enabled ? 'on' : ''}">${icon(image)}</div>
      <div><h3>${title}</h3><small>${escape(detail)}</small></div>${enabled === undefined ? '' : badge(enabled ? (title === names.pre && spec.preRuns === 0 ? '0 次可派发' : '执行') : '跳过',
        enabled ? 'indigo' : '')}</li>`).join('')}
    </ol></section>`;
}

function projectDetails(entry) {
  return `<dl>
    <div><dt>工作树</dt><dd><code>${escape(entry.root)}</code></dd></div>
    <div><dt>分支</dt><dd>${escape(entry.branch || '不可用')}</dd></div>
    <div><dt>Git Remote</dt><dd>${escape(entry.remote || '未配置')}</dd></div>
    <div><dt>审核 CLI</dt><dd><code>${escape(entry.detectedEnginePath || '未检测到')}</code>
      ${entry.engineVersion ? badge(entry.engineVersion, 'indigo') : ''}</dd></div>
    <div><dt>实际配置</dt><dd><code>${escape(entry.actualConfig || '未绑定')}</code>
      ${entry.actualConfig ? badge(entry.configMode === 'wrapper' ? '包装器默认路径' : '需显式传入 --config') : ''}</dd></div>
    ${entry.shared.length ? `<div><dt>共享此文件的项目</dt><dd>${escape(entry.shared.map(item => item.name).join('、'))}</dd></div>` : ''}
  </dl>`;
}

function projectList() {
  return state.projects.length ? `<div class="stack">${state.projects.map(entry => `<section class="panel">
    <div class="panel-head"><div class="inline"><h2>${escape(entry.name)}</h2>${badge(...status[entry.compatibility])}</div>
    <div class="actions">${button('project-edit', '编辑', 'small', '', `data-id="${entry.id}"`)}
    ${button('project-remove', '移除', 'small danger', '', `data-id="${entry.id}"`)}</div></div>
    ${projectDetails(entry)}</section>`).join('')}</div>` : emptyProject();
}

function toggle(field, label, enabled) {
  return `<button class="switch" type="button" role="switch" aria-label="${label}" aria-checked="${enabled}"
    data-action="toggle" data-field="${field}" ${state.busy ? 'disabled' : ''}></button>`;
}

function workflow(spec) {
  return `<div class="overview"><div class="stack"><section class="panel">
    <div class="panel-head"><h2>审核阶段</h2></div>
    <div class="row"><div><h3>${names.pre}</h3><small>在开发者本地验证期间执行独立前审</small></div>${toggle('pre', names.pre, spec.pre)}</div>
    <div class="row"><div><h3>${names.formal}</h3><small>在 Draft PR 上执行正式独立审核</small></div>${toggle('formal', names.formal, spec.formal)}</div>
    </section><section class="panel"><div class="panel-head"><h2>轮次限制</h2></div>
    <div class="fields">
      ${limit('preRuns', '独立前审次数', spec.preRuns, 1)}
      ${limit('fixRounds', '前审修复轮次', spec.fixRounds, 3)}
    </div><div class="row"><div><h3>正式审核软上限</h3><small>继续下一轮需要 Owner 明确授权</small></div>${badge(spec.formalRounds + ' 轮')}</div>
    </section><section class="panel"><div class="panel-head"><h2>风险与门禁</h2></div>
    <label>模拟风险等级<select id="risk-choice">${['R0', 'R1', 'R2', 'R3'].map(risk =>
      `<option ${risk === state.risk ? 'selected' : ''}>${risk}</option>`).join('')}</select></label>
    <div class="row"><p class="muted">${state.risk === 'R0' ?
      'R0 的 CLI 全量入口只记录 Git 差异检查，其他 R0 验证按仓库规范手工执行。' :
      '执行仓库现有快速和全量验证。具体检查与改动范围及项目规范相关。'}</p></div>
    <div class="row"><p class="muted">${state.risk === 'R3' ?
      'R3 需要独立 Verifier，争议项与未解决的高风险缺陷仍按原规则检查。' :
      '争议项与需要定向验证的缺陷按原规则交给独立 Verifier。'} 正式审核可能仍存在 REVIEW_REQUIRED。</p></div>
    </section></div>
    ${flowPreview(spec)}</div>`;
}

function limit(field, label, value, max) {
  return `<label>${label}<select data-field="${field}" data-kind="number">
    ${Array.from({ length: max + 1 }, (_, n) => `<option value="${n}" ${n === value ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
}

function rolesPage(spec) {
  return `<div class="stack"><section class="panel"><div class="panel-head"><h2>流程参与者</h2></div>
    <div class="row"><strong>Developer</strong><span class="muted">开发、修复和本地验证</span></div>
    <div class="row"><strong>Owner</strong><span class="muted">人工决策和最终审批</span></div></section>
    ${Object.entries(spec.roles).map(([role, list]) => `<section class="panel">
      <div class="panel-head"><div><h2>${role === 'pre' ? 'Pre Reviewer' : role === 'formal' ? 'Formal Reviewer' : 'Verifier'}</h2>
      <p>${role === 'pre' ? 'PR 前独立审核' : role === 'formal' ? 'PR 后正式独立审核' : '独立核实缺陷与修复'}</p></div>
      <label><span class="sr-only">增加候选工具</span><select data-add-role="${role}">
        <option value="">添加候选工具</option>${['codex', 'pi', 'agv'].filter(tool => !list.includes(tool))
          .map(tool => `<option value="${tool}">${names[tool]}</option>`).join('')}</select></label></div>
      <ol class="ordered">${list.map((tool, index) => `<li class="row"><span>${index + 1}</span>
        <div><strong>${names[tool]}</strong> ${badge(spec.tools[tool].enabled ? '已启用' : '已禁用',
          spec.tools[tool].enabled ? 'green' : '')}
        ${badge(spec.tools[tool].provider && spec.tools[tool].isolation_evidence ? '已填写接入信息' : '待配置', '')}</div>
        <div class="actions">${roleButton(role, index, 'up', '上移', index === 0)}
          ${roleButton(role, index, 'down', '下移', index === list.length - 1)}
          ${roleButton(role, index, 'remove', '移除', false)}</div></li>`).join('')}</ol>
      ${list.length ? '' : '<p class="muted">当前没有候选工具。</p>'}</section>`).join('')}
    <div class="pill-note">审核派发仍遵循原有授权。候选顺序可作为选择参考。</div></div>`;
}

function roleButton(role, index, action, label, disabled) {
  return button('role-order', label, 'small', '',
    `data-role="${role}" data-index="${index}" data-move="${action}" ${disabled ? 'disabled' : ''}`);
}

function toolsPage(spec) {
  return `<div class="stack"><div class="actions">${button('detect', '检测已保存的工具配置', '', 'tools')}
    <small>使用本地路径与版本检查，模型连通性和隔离结论单独验证。</small></div>
    ${Object.entries(spec.tools).map(([tool, item]) => {
      const detection = state.detection?.find(entry => entry.name === tool);
      const fields = tool === 'agv' ? [['provider', 'Provider'], ['model', 'Model'], ['version', '宿主版本']] :
        [['path', 'CLI 路径'], ['provider', 'Provider'], ['model', tool === 'pi' ? 'Model ID' : 'Model'],
          ['effort', 'Effort'], ['timeout', '超时（秒）']];
      return `<section class="panel"><div class="panel-head">
        <div class="inline"><span class="glyph">${icon('tools')}</span><div><h2>${names[tool]}</h2>
        <p>${tool === 'agv' ? '宿主交接，使用现有结果导入流程' : '复用本地 CLI 与既有认证'}</p></div></div>
        ${toggle(`tools.${tool}.enabled`, '启用 ' + names[tool], Boolean(item.enabled))}</div>
        <form class="tool-form stack" data-tool="${tool}">
        <div class="fields">${fields.map(([field, label]) => `<label>${label}<input name="${field}"
          ${field === 'timeout' ? 'type="number" min="1" step="1"' : 'type="text"'}
          value="${escape(item[field] ?? (field === 'timeout' ? 300 : field === 'path' ? tool : ''))}"></label>`).join('')}
          <label class="full">隔离证据<input name="isolation_evidence" value="${escape(item.isolation_evidence)}"></label></div>
        <div><button class="button" type="submit">应用工具参数</button></div></form>
        ${detection ? `<div class="row"><div><h3>已保存配置的检测结果</h3>
          <small>${escape(detection.path || (tool === 'agv' ? '使用宿主交接' : 'CLI 不可用'))}
          ${detection.version ? ' · ' + escape(detection.version) : ' · 无 CLI 版本结果'}</small></div>
          ${badge(detection.complete ? '前置字段齐备' : '前置条件待补充', detection.complete ? 'indigo' : 'orange')}</div>
          <p class="muted">隔离证据${detection.evidenceExists === true ? '路径存在' :
            detection.evidenceExists === false ? '路径不可用' : detection.evidenceConfigured ? '已填写引用，待人工核实' : '未配置'}</p>` : ''}
        </section>`;
    }).join('')}</div>`;
}

function configuration(active) {
  const shared = active.shared.map(item => item.name).join('、');
  return `<div class="stack">
    ${shared ? `<div class="pill-note warning">共享配置也用于 ${escape(shared)}。</div>` : ''}
    ${state.config.warning ? `<div class="pill-note error">${escape(state.config.warning)}</div>` : ''}
    <section class="panel"><div class="panel-head"><div><h2>原始配置</h2><p class="mono">${escape(active.actualConfig)}</p></div>
      ${badge(state.config.jsonc ? 'JSONC' : 'JSON', 'indigo')}</div>
      <label><span class="sr-only">配置文件内容</span><textarea id="config-source" class="mono" spellcheck="false"
      autocapitalize="off" autocomplete="off"></textarea></label></section>
    <section class="panel"><div class="panel-head"><h2>备份与恢复</h2></div>
    ${state.config.backups.length ? state.config.backups.map(item => `<div class="row">
      <span>${escape(new Date(item.createdAt).toLocaleString('zh-CN'))}</span>
      ${button('restore', '预览恢复', 'small', '', `data-id="${item.id}"`)}</div>`).join('') :
      '<p class="muted">首次写入前会自动保留原配置。</p>'}</section></div>`;
}

function tasks() {
  const task = state.task;
  const spec = state.config.settings;
  return `<div class="stack"><section class="panel"><div class="panel-head"><h2>查找现有任务</h2></div>
    <form id="task-lookup" class="actions"><input name="id" aria-label="Task ID" placeholder="32 位 Task ID"
      value="${escape(state.taskId)}" required pattern="[a-f0-9]{32}" size="34">
      <button class="button primary" type="submit">查询任务</button></form></section>
    ${task ? `<section class="panel"><div class="panel-head">
      <div><h2 class="mono">${escape(task.id)}</h2><p>来源为审核 CLI 的 status</p></div>${badge(task.risk || '未知风险', 'indigo')}</div>
      ${Object.entries(task.stages).map(([role, stage]) => `<div class="row">
        <div><h3>${names[role]}</h3><small>项目配置 ${spec?.[role] ? 'ON' : 'OFF'} · 生效 ${stage.enabled ? 'ON' : 'OFF'}
        · 来源 ${({ task: '任务覆盖', config: '项目配置', default: '引擎默认值' })[stage.source]} · 已使用 ${escape(stage.runs)} 次</small>
        ${stage.status ? badge(zh(stage.status), stage.status === 'INCOMPLETE' ? 'orange' : '') : ''}
        ${stage.failure ? badge(zh(stage.failure), 'orange') : ''}</div>
        <label><span class="sr-only">${names[role]}任务覆盖</span><select data-task-role="${role}">
          ${['inherit', 'on', 'off'].map(value => `<option value="${value}" ${value === stage.override ? 'selected' : ''}>${value.toUpperCase()}</option>`).join('')}
        </select></label></div>`).join('')}
      <div class="row"><strong>审核阻塞</strong><div class="actions">${task.blockers.map(value => badge(zh(value), 'orange')).join('') ||
        '<small>CLI 未报告审核阻塞</small>'}</div></div></section>` : ''}</div>`;
}

const historyView = { tasks: [], detail: null, severity: '', state: '' };

async function refreshHistory() {
  historyView.tasks = await api(endpoint('history'));
  if (historyView.detail) await selectHistory(historyView.detail.id);
}
async function selectHistory(id) {
  historyView.detail = null;
  historyView.detail = await api(endpoint('history'), 'POST', { id });
}

const labels = { id: '编号', role: '阶段', branch: '分支', risk: '风险', focus: '审核重点',
  imported: '已导入', tool: '工具', provider: '提供商', model: '模型', effort: '推理强度', version: '版本',
  owner_ref: '负责人引用', host_session: '宿主会话', isolation_evidence: '隔离证据', round: '轮次', scope: '范围',
  problem: '问题', evidence: '证据', trigger: '触发条件', impact: '影响', recommendation: '建议',
  resolution: '处理说明', verifier: '验证者', confirms: '佐证对象', state: '状态', path: '文件', start: '起始行', end: '结束行',
  findings: '关联 Finding', outcome: '结果', command: '命令', exit_code: '退出码', head: 'HEAD', evidence_version: '证据版本',
  log: '日志文件名', reason: '原因', execution: '执行编号', finding: 'Finding', choice: '选择', source: '来源',
  mode: '模式', pr: 'PR', owner_review: '负责人复核', attempts: '历次验证日志', result: '结果', enabled: '启用',
  runs: '执行次数', override: '任务覆盖', status: '阶段状态', failure: '异常' };
const valueLabels = {
  SKIPPED: '已跳过', PREPARED: '已准备', INCOMPLETE: '未完成', PASS: '通过', LGTM: '认可',
  BLOCKED: '已阻塞', CANCELLED: '已取消', 'Changes requested': '要求修改', FINDINGS: '有发现',
  QUOTA_EXHAUSTED: '配额耗尽', RATE_LIMIT: '触发限流', AUTH_FAILED: '鉴权失败', INVALID_API_KEY: 'API Key 无效',
  CLI_UNAVAILABLE: 'CLI 不可用', MODEL_UNAVAILABLE: '模型不可用', PROVIDER_UNAVAILABLE: '提供商不可用',
  NETWORK_ERROR: '网络错误', TIMEOUT: '超时', INVALID_RESULT: '结果无效', CONFIG_CHANGED: '配置已变更',
  CLI_FAILED: 'CLI 执行失败', EMPTY_RESULT: '结果为空', PREFLIGHT_REJECTED: '前置检查被拒绝',
  INVALID_RESULT_OR_EVIDENCE: '结果或证据无效',
  REVIEW_REQUIRED: '需要审核', OWNER_REQUIRED: '需要负责人授权', HIGH_RISK_OPEN: '高风险未关闭', VERIFIER_REQUIRED: '需要验证者',
  candidate: '候选', confirmed: '已确认', false_positive: '误报', fixed: '已修复', verified: '已验证', unresolved: '未解决',
  P0: 'P0 致命', P1: 'P1 严重', P2: 'P2 一般', P3: 'P3 轻微'
};
const zh = value => (value != null && valueLabels[value]) || value;
const zhList = value => Array.isArray(value) ? value.map(zh).join('、') : zh(value);
const time = value => { const d = new Date(value); return isNaN(d) ? value : d.toLocaleString('zh-CN', { hour12: false }); };
function metadata(obj) {
  return Object.entries(obj || {}).filter(([,v]) => v != null && v !== '' && (!Array.isArray(v) || v.length))
    .map(([k,v]) => `<div><small>${escape(labels[k] || k)}</small> ${escape(Array.isArray(v) ? v.map(zh).join(' · ') : zh(v))}</div>`).join('');
}
function historyPage() {
  const { tasks, detail: t } = historyView;
  const section = (title, html) => `<section class="panel rf-history"><h2>${title}</h2>${html || '<p>暂无记录</p>'}</section>`;
  const query = `<form id="history-query" class="actions"><input name="id" required aria-label="Task ID" pattern="[a-f0-9]{32}" placeholder="32 位 Task ID" size="34"><button class="button">查询</button>
    ${button('history-refresh','刷新')}</form>`;
  const index = section('项目任务', query + (tasks.map(row => `<div class="row"><div>
    ${button('history-select', row.id, '', '', `data-id="${escape(row.id)}"`)}
    <small>PR ${escape(row.pr ?? '—')} · ${escape(row.risk)} · 审核 ${escape(row.rounds)} 次 · 开放 Finding ${escape(row.openFindings)} · ${escape(time(row.updatedAt))}</small></div>
    ${badge(zh(row.latestError || row.stages.formal.status || row.stages.pre.status || '暂无审核'))}</div>`).join('') || '<p>暂无可读取的任务。</p>'));
  if (!t) return index;
  const filter = (key, title, options) => `<label>${title}<select data-history-filter="${key}">${['',...options].map(v =>
    `<option value="${escape(v)}" ${historyView[key] === v ? 'selected' : ''}>${escape(v ? zh(v) : '全部')}</option>`).join('')}</select></label>`;
  const findings = t.reviews.flatMap(r => r.findings).filter(f => (!historyView.severity || f.severity === historyView.severity) &&
    (!historyView.state || f.state === historyView.state));
  const commits = r => ['head','base','previous'].filter(k => r[k]).map(k =>
    `<code title="${escape(r[k])}">${k} ${escape(r[k].slice(0,10))}</code>`).join(' · ');
  return index + section('任务概览', `<h3>${escape(t.id)}</h3>${metadata({ pr:t.pr, risk:t.risk, ...t.selection })}
    <p>阻塞条件 · ${escape(t.blockers.map(zh).join('、') || '无')}</p>${t.halt ? badge(zh(t.halt),'orange') : ''}
    ${t.handoff ? '<h3>负责人交接</h3>' + metadata(t.handoff) : ''}
    ${Object.entries(t.stages).map(([role,s]) => `<details><summary>${escape(names[role])}</summary>${metadata(s)}</details>`).join('')}`) +
    section('审核执行记录', t.reviews.map(r => `<article><h3>${escape(names[r.role] || r.role)} · ${escape(r.id)}</h3>
      <p>历史结果 ${badge(zh(r.status) || '未记录')}　当前快照有效性 ${badge(zh(r.current_status) || '未记录')}</p>
      ${commits(r)}${metadata({branch:r.branch,risk:r.risk,focus:r.focus,imported:r.imported,...r.attempt})}
      ${r.last_failure ? badge(zh(r.last_failure),'orange') : ''}${r.continuation ? '<h4>继续审核授权</h4>'+metadata(r.continuation) : ''}
      ${r.checks.map(c => typeof c === 'object' ? metadata(c) : escape(c)).join(' ')}</article>`).join('')) +
    section('Finding', '<div class="actions">'+ filter('severity','严重级别',['P0','P1','P2','P3']) +
      filter('state','状态',['candidate','confirmed','false_positive','fixed','verified','unresolved'])+'</div>' +
      (findings.map(({id,severity,state,path,start,end,layer,disputed,recheckRequired,history,...rest}) =>
        `<details><summary>${badge(zh(severity))} ${escape(zh(state))} · ${escape(path)}:${escape(start)}-${escape(end)} · ${escape(layer || 'worktree')}
        ${disputed ? badge('有争议','orange') : ''}${recheckRequired ? badge('需复核','orange') : ''}</summary>
        ${metadata({id,...rest})}<h4>状态迁移历史</h4>${history.map(h => '<article>'+metadata(h)+'</article>').join('') || '暂无记录'}</details>`).join('') || '<p>无匹配 Finding</p>')) +
    section('修复轮次',t.fixes.map((f,i) => `<article><h3>第 ${i+1} 轮</h3>${metadata(f)}</article>`).join('')) +
    section('验证摘要',t.verifications.map(v => '<article>'+metadata(v)+'</article>').join('')) +
    section('事件与异常',t.events.map(({time: at,action,error,delivery,...rest}) => `<article><small>${escape(time(at))}</small><h3>${escape(action)}</h3>
      ${error ? badge(zh(error),'orange') : ''}${delivery ? badge('delivery='+delivery,'orange') : ''}
      ${delivery === 'unknown' ? '<p>送达状态未知，请由负责人核实；不会自动重发。</p>' : ''}${metadata(rest)}</article>`).join(''));
}

async function load(id = state.projectId) {
  state.projects = await api('projects');
  state.projectId = state.projects.some(item => item.id === id) ? id : state.projects[0]?.id || '';
  localStorage.setItem('rf-project', state.projectId);
  state.config = null;
  state.draft = '';
  state.task = null;
  state.taskId = '';
  Object.assign(historyView, { tasks: [], detail: null, severity: '', state: '' });
  state.detection = null;
  if (project()?.compatibility === 'ready') {
    state.config = await api(endpoint('config'));
    state.draft = state.config.text;
    if (state.page === 'history') await refreshHistory();
  }
}

function openProjectForm(entry) {
  dialog.innerHTML = `<form id="project-form" class="stack" data-id="${entry?.id || ''}">
    <h2>${entry ? '编辑项目' : '添加项目'}</h2>
    <div class="fields">
      <label class="full">项目名称<input name="name" required maxlength="120" value="${escape(entry?.name)}"></label>
      <label class="full">Git 仓库绝对路径<input name="root" required placeholder="/path/to/repository" value="${escape(entry?.root)}"></label>
      <label class="full">审核配置的绝对路径<input name="configPath" placeholder="留空时检查已验证包装器的默认配置"
        value="${escape(entry?.configPath)}"></label>
      <label class="full">审核引擎的绝对路径<input name="enginePath" placeholder="留空时检查仓库 tools/pr-ai-review/scripts/review.py"
        value="${escape(entry?.enginePath)}"></label>
      <label class="full">任务状态目录<input name="statePath" placeholder="默认使用 ~/.local/state/usremote-review"
        value="${escape(entry?.statePath)}"></label>
    </div>
    <p class="muted">填写配置路径时，外部 CLI 也须用 <code>--config</code> 指向此文件。</p>
    <p class="pill-note error dialog-error" role="alert" hidden></p>
    <div class="actions">${button('dialog-close', '取消')}<button class="button primary" type="submit">保存项目</button></div>
    </form>`;
  dialog.showModal();
}

function confirmation(title, message, label, confirm) {
  dialog.innerHTML = `<div class="stack"><h2>${title}</h2><p>${escape(message)}</p>
    <p class="pill-note error dialog-error" role="alert" hidden></p>
    <div class="actions">${button('dialog-close', '取消')}${button('confirm', label, 'primary')}</div></div>`;
  confirmDialog = confirm;
  dialog.showModal();
}
let confirmDialog = null;

function protectDraft(action) {
  if (dirty()) {
    confirmation('有未保存的修改', '继续操作会丢弃当前项目的配置草稿。', '丢弃草稿并继续', action);
    return;
  }
  return action();
}

async function edit(changes) {
  const result = await api(endpoint('edit'), 'POST', { ...baseline(), text: state.draft, changes });
  state.draft = result.text;
  state.config.formText = result.text;
  state.config.formSettings = result.settings;
}

async function preview(backupId) {
  const body = { ...baseline(), ...(backupId ? { backup: backupId } : { text: state.draft }) };
  const result = await api(endpoint('diff'), 'POST', body);
  if (!result.patch) {
    announce('文件内容一致。');
    return;
  }
  const shared = project().shared.length ? '。同时影响共享项目 ' + project().shared.map(item => item.name).join('、') : '';
  dialog.innerHTML = `<div class="stack"><h2>${backupId ? '预览恢复' : '保存前检查差异'}</h2>
    <p class="muted">${escape(project().actualConfig + shared)}</p>
    <pre>${result.patch.split('\n').map(line =>
      `<span class="${line.startsWith('+') ? 'diff-add' : line.startsWith('-') ? 'diff-remove' : ''}">${escape(line)}</span>`).join('\n')}</pre>
    <p class="pill-note error dialog-error" role="alert" hidden></p>
    <div class="actions">${button('dialog-close', '取消')}
      ${button('confirm', backupId ? '恢复备份' : '确认保存', 'primary')}</div></div>`;
  confirmDialog = async () => {
    await api(endpoint(backupId ? 'restore' : 'config'), 'POST', body);
    await load();
    dialog.close();
    announce(backupId ? '已恢复配置，并备份恢复前的版本。' : '已写入实际配置文件，原版本已备份。');
  };
  dialog.showModal();
}

async function queryTask(id) {
  state.taskId = id;
  state.task = null;
  state.task = await api(endpoint('task'), 'POST', { ...baseline(), id });
}

async function action(event) {
  const button = event.target.closest('button[data-action]');
  if (!button || button.disabled) return;
  const { action, field, id, role, move } = button.dataset;
  if (action === 'theme') {
    setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    return;
  }
  if (action === 'history-refresh') return refreshHistory();
  if (action === 'history-select') return selectHistory(id);
  if (action === 'nav') {
    page(button.dataset.page);
    if (state.page === 'history' && state.config) await refreshHistory();
    return;
  }
  if (action === 'dialog-close') {
    dialog.close();
    return;
  }
  if (action === 'confirm') {
    const confirm = confirmDialog;
    return confirm?.();
  }
  if (action === 'project-add' || action === 'project-edit') {
    return protectDraft(() => {
      if (dialog.open) dialog.close();
      openProjectForm(state.projects.find(item => item.id === id));
    });
  }
  if (action === 'project-remove') {
    const entry = state.projects.find(item => item.id === id);
    return confirmation('移除项目关联', `从 ReviewFlow 移除「${entry.name}」。此操作只删除项目关联。`, '移除关联', async () => {
      if (id === state.projectId && dirty()) throw new Error('请先保存或重新加载配置草稿。');
      await api('projects/' + id, 'DELETE');
      dialog.close();
      const all = await api('projects');
      if (id === state.projectId) await load();
      else state.projects = all;
      announce('项目关联已移除。');
    });
  }
  if (action === 'reload') return protectDraft(async () => {
    if (dialog.open) dialog.close();
    await load();
    announce('已重新加载本地配置。');
  });
  if (action === 'preview') return preview();
  if (action === 'restore') return protectDraft(() => {
    if (dialog.open) dialog.close();
    return preview(id);
  });
  if (action === 'detect') return void (state.detection = await api(endpoint('tools')));
  if (action === 'toggle') return edit([{ field, value: button.getAttribute('aria-checked') !== 'true' }]);
  if (action === 'role-order') {
    const index = Number(button.dataset.index);
    const list = [...settings().roles[role]];
    if (move === 'remove') list.splice(index, 1);
    else {
      const target = index + (move === 'up' ? -1 : 1);
      [list[index], list[target]] = [list[target], list[index]];
    }
    return edit([{ field: 'roles.' + role, value: list }]);
  }
}

async function change(event) {
  const input = event.target;
  if (input.dataset.historyFilter) { historyView[input.dataset.historyFilter] = input.value; return; }
  if (input.id === 'theme-choice') return setTheme(input.value);
  if (input.id === 'risk-choice') { state.risk = input.value; return; }
  if (input.id === 'project-select') {
    const id = input.value;
    return protectDraft(async () => {
      if (dialog.open) dialog.close();
      await load(id);
    });
  }
  if (input.dataset.addRole && input.value) {
    const role = input.dataset.addRole;
    return edit([{ field: 'roles.' + role, value: [...settings().roles[role], input.value] }]);
  }
  if (input.dataset.field) return edit([{ field: input.dataset.field, value: Number(input.value) }]);
  if (input.dataset.taskRole) {
    if (dirty()) throw new Error('请先处理项目配置草稿，再更新任务覆盖。');
    await api(endpoint('task'), 'POST', { ...baseline(), id: state.taskId,
      change: { role: input.dataset.taskRole, choice: input.value } });
    announce('任务覆盖已通过审核 CLI 更新。');
    await queryTask(state.taskId);
  }
}

async function submit(event) {
  event.preventDefault();
  const form = event.target;
  const data = Object.fromEntries(new FormData(form));
  if (form.id === 'project-form') {
    const entry = form.dataset.id;
    const saved = await api(entry ? 'projects/' + entry : 'projects', entry ? 'PUT' : 'POST', data);
    dialog.close();
    page('projects');
    await load(saved.id);
    announce('项目关联已保存。');
  } else if (form.matches('#history-query')) {
    await selectHistory(data.id);
  } else if (form.matches('#task-lookup')) {
    await queryTask(data.id);
  } else if (form.matches('.tool-form')) {
    const tool = form.dataset.tool;
    const current = settings().tools[tool];
    const defaults = { timeout: '300', path: tool };
    const changes = Object.entries(data).filter(([key, value]) =>
      value !== String(current[key] ?? defaults[key] ?? '')).map(([key, value]) => ({
      field: `tools.${tool}.${key}`,
      value: key === 'timeout' ? Number(value) : key === 'path' ? (value || tool) : (value || null),
    }));
    if (changes.length) await edit(changes);
  }
}

async function perform(handler, event) {
  if (state.busy) {
    if (event.type === 'submit') event.preventDefault();
    return;
  }
  if (event.type === 'click' && !event.target.closest('button[data-action]')) return;
  if (event.type === 'change' &&
      !event.target.matches('[data-history-filter], #theme-choice, #risk-choice, #project-select, [data-add-role], [data-field], [data-task-role]')) return;
  state.busy = true;
  state.notice = null;
  let failed = false;
  try {
    await handler(event);
  } catch (error) {
    failed = true;
    const message = dialog.open ? dialog.querySelector('.dialog-error') : null;
    if (message) {
      message.textContent = error.message;
      message.hidden = false;
    } else announce(error.message, 'error');
  } finally {
    state.busy = false;
    if (!failed || !dialog.open) render();
  }
}

document.addEventListener('click', event => perform(action, event));
document.addEventListener('change', event => perform(change, event));
document.addEventListener('submit', event => perform(submit, event));
document.addEventListener('input', event => {
  if (event.target.id !== 'config-source') return;
  const saved = state.config.text;
  state.draft = saved.includes('\r\n') && !saved.replaceAll('\r\n', '').includes('\n') ?
    event.target.value.replaceAll('\n', '\r\n') : event.target.value;
  $('#dirty-tag').hidden = !dirty();
  $('#save-draft').disabled = !dirty();
});
window.addEventListener('beforeunload', event => {
  if (dirty()) event.preventDefault();
});

setTheme(localStorage.getItem('rf-theme') === 'dark' ? 'dark' : 'light');
const initial = location.hash.slice(1);
if (Object.hasOwn(pages, initial)) state.page = initial;
try {
  token = (await api('session')).token;
  await load();
} catch (error) {
  announce(error.message, 'error');
}
render();
