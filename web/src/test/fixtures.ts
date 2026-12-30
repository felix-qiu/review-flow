import { vi } from 'vitest'
import type { ConfigInfo, ProjectDetail, TaskDetail, TaskInfo, TaskRow } from '@/lib/api'

export const projectA: ProjectDetail = {
  id: 'a'.repeat(36).slice(0, 8) + '-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  name: '项目A', root: '/tmp/a', enginePath: '/tmp/engine.py',
  configPath: '/tmp/a.jsonc', statePath: '/tmp/state',
  compatibility: 'ready', shared: [], configMode: 'explicit',
  actualConfig: '/tmp/a.jsonc', detectedEnginePath: '/tmp/engine.py', engineVersion: 'v1',
}
// 保证 id 是合法 uuid 形态（服务端 36 位；前端仅作 key 使用）
projectA.id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
export const projectB: ProjectDetail = {
  ...projectA, id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', name: '项目B',
  configPath: '/tmp/b.jsonc', actualConfig: '/tmp/b.jsonc',
}

export const configOf = (text: string, revision = 1): ConfigInfo => ({
  text, formText: text, revision, binding: 'binding-' + revision, jsonc: true,
  warning: null, backups: [], shared: [],
  formSettings: settingsOf(), settings: settingsOf(),
})

export const settingsOf = () => ({
  pre: true, formal: false, preRuns: 1, fixRounds: 3, formalRounds: 3,
  roles: { pre: ['pi'], formal: [], verifier: [] },
  tools: {},
})

export const taskRow: TaskRow = {
  id: 'c'.repeat(32), pr: '12', risk: 'R2',
  stages: { pre: { enabled: true, source: 'config', runs: 1, status: 'passed', failure: null, override: 'inherit' } },
  blockers: [], halt: null, handoff: null, rounds: 1, openFindings: 0,
  latestError: null, updatedAt: new Date().toISOString(),
}

export const taskDetail: TaskDetail = {
  ...taskRow, review_blockers: [], selection: null, recheck_required: [],
  handoff: null as TaskDetail['handoff'],
  reviews: [], fixes: [], verifications: [], events: [],
}

export const taskInfo: TaskInfo = {
  id: 'c'.repeat(32), risk: 'R2',
  stages: { pre: { enabled: true, source: 'config', runs: 1, status: 'passed', failure: null, override: 'inherit' } },
  blockers: [],
}

type Mocked = Record<string, unknown>
export const mockApi = (over: Mocked) => vi.doMock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<object>()), ...over,
}))

export const flush = () => new Promise<void>((r) => setTimeout(r, 0))
