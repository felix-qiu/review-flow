let token = '';

async function fetchSession(): Promise<string> {
  const res = await fetch('/api/session');
  const data = await res.json();
  return data.token ?? '';
}

async function ensureToken() {
  if (!token) token = await fetchSession();
}

export async function api<T>(path: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET', body?: unknown): Promise<T> {
  await ensureToken();
  const send = () => fetch('/api/' + path, {
    method,
    headers: {
      'X-ReviewFlow-Token': token,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let res = await send();
  // 服务重启会换 token；401 时重取一次再试，避免整页手动刷新。
  if (res.status === 401) {
    token = await fetchSession();
    res = await send();
  }
  let result: unknown;
  try {
    result = await res.json();
  } catch {
    throw new Error(res.ok ? '响应不是有效的 JSON。' : `本地请求失败（HTTP ${res.status}）。`);
  }
  if (!res.ok) throw new Error((result as { error?: string }).error ?? '本地请求失败。');
  return result as T;
}

export interface Project {
  id: string;
  name: string;
  root: string;
  enginePath: string | null;
  configPath: string | null;
  statePath: string | null;
  branch?: string;
  remote?: string;
  compatibility: string;
}

export interface TaskRow {
  id: string;
  pr: string | null;
  risk: string;
  stages: Record<string, { enabled: boolean; source: string; runs: number; status: string | null; failure: string | null; override: string }>;
  blockers: string[];
  halt: string | null;
  handoff: unknown;
  rounds: number;
  openFindings: number;
  latestError: string | null;
  updatedAt: string;
}

export interface Finding {
  id: string;
  path: string;
  start: number | null;
  end: number | null;
  layer: string | null;
  confirms: string | null;
  disputed: string | null;
  problem: string;
  evidence: string;
  trigger: string;
  impact: string;
  recommendation: string;
  resolution: string | null;
  verifier: string | null;
  severity: string;
  state: string;
  recheckRequired: boolean;
  history: Record<string, string>[];
}

export interface Review {
  id: string;
  role: string;
  branch: string;
  risk: string;
  focus: string;
  imported: string | null;
  head: string | null;
  base: string | null;
  previous: string | null;
  status: string | null;
  current_status: string | null;
  attempt: Record<string, string> | null;
  last_failure: string | null;
  continuation: Record<string, string> | null;
  checks: unknown[];
  findings: Finding[];
}

export interface TaskDetail {
  id: string;
  pr: string | null;
  halt: string | null;
  risk: string;
  stages: Record<string, { enabled: boolean; source: string; runs: number; status: string | null; failure: string | null; override: string }>;
  blockers: string[];
  review_blockers: string[];
  selection: Record<string, string> | null;
  handoff: Record<string, unknown> | null;
  recheck_required: string[];
  reviews: Review[];
  fixes: { outcome: string; evidence: string; findings: string[] }[];
  verifications: Record<string, unknown>[];
  events: { action: string; role: string | null; execution: string | null; tool: string | null; delivery: string | null; finding: string | null; choice: string | null; time: string; error: string | null }[];
}

export const historyApi = {
  list: (projectId: string) => api<TaskRow[]>(`projects/${projectId}/history`),
  detail: (projectId: string, id: string) => api<TaskDetail>(`projects/${projectId}/history`, 'POST', { id }),
};

export interface ToolConfig {
  enabled?: boolean;
  path?: string;
  provider?: string;
  model?: string;
  effort?: string;
  timeout?: number;
  version?: string;
  isolation_evidence?: string;
}

export interface FormSettings {
  pre: boolean;
  formal: boolean;
  preRuns: number;
  fixRounds: number;
  formalRounds: number;
  roles: { pre: string[]; formal: string[]; verifier: string[] };
  tools: Record<string, ToolConfig>;
}

export interface BackupEntry { id: string; createdAt: string }

export interface ConfigInfo {
  text: string;
  formText: string;
  formSettings: FormSettings;
  settings: FormSettings;
  revision: number;
  binding: string;
  warning: string | null;
  jsonc: boolean;
  backups: BackupEntry[];
  shared: { name: string }[];
}

export interface Detection { name: string; path: string | null; version: string | null; complete: boolean; evidenceExists: boolean | null; evidenceConfigured: boolean }

export interface TaskInfo {
  id: string;
  risk: string | null;
  stages: Record<string, { enabled: boolean; source: string; runs: number; status: string | null; failure: string | null; override: string }>;
  blockers: string[];
}

export const projectsApi = {
  list: () => api<ProjectDetail[]>('projects'),
  create: (data: Record<string, string>) => api<Project>('projects', 'POST', data),
  update: (id: string, data: Record<string, string>) => api<Project>(`projects/${id}`, 'PUT', data),
  remove: (id: string) => api<void>(`projects/${id}`, 'DELETE'),
};

export const configApi = {
  get: (projectId: string) => api<ConfigInfo>(`projects/${projectId}/config`),
  edit: (projectId: string, body: { revision: number; binding: string; text: string; changes: { field: string; value: unknown }[] }) =>
    api<{ text: string; settings: FormSettings }>(`projects/${projectId}/edit`, 'POST', body),
  diff: (projectId: string, body: { revision: number; binding: string; text?: string; backup?: string }) =>
    api<{ patch: string }>(`projects/${projectId}/diff`, 'POST', body),
  save: (projectId: string, body: { revision: number; binding: string; text: string }) =>
    api<void>(`projects/${projectId}/config`, 'POST', body),
  restore: (projectId: string, body: { revision: number; binding: string; backup: string }) =>
    api<void>(`projects/${projectId}/restore`, 'POST', body),
};

export const toolsApi = {
  detect: (projectId: string) => api<Detection[]>(`projects/${projectId}/tools`),
};

export const taskApi = {
  get: (projectId: string, body: { revision: number; binding: string; id: string }) =>
    api<TaskInfo>(`projects/${projectId}/task`, 'POST', body),
  override: (projectId: string, body: { revision: number; binding: string; id: string; change: { role: string; choice: string } }) =>
    api<{ updated: boolean }>(`projects/${projectId}/task`, 'POST', body),
};

export type ProjectDetail = Project & { shared: { name: string }[]; configMode: string; actualConfig: string | null; detectedEnginePath: string | null; engineVersion: string | null }
