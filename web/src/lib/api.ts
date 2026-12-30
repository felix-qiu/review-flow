let token = '';

async function ensureToken() {
  if (token) return;
  const res = await fetch('/api/session');
  const data = await res.json();
  token = data.token ?? '';
}

export async function api<T>(path: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET', body?: unknown): Promise<T> {
  await ensureToken();
  const res = await fetch('/api/' + path, {
    method,
    headers: {
      'X-ReviewFlow-Token': token,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await res.json();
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
