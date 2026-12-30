import { describe, expect, test, beforeEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { ProjectsProvider, useProjects } from './use-projects'
import { ConfigProvider, useConfig } from './use-config'
import { projectA, projectB, configOf } from '../test/fixtures'
import { installFetchMock, bodyOf, flush, deferred } from '../test/api-mock'

const TEXT_A = '{"mode":"off","name":"A"}\n'
const TEXT_B = '{"mode":"off","name":"B"}\n'

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <ProjectsProvider>
    <ConfigProvider>{children}</ConfigProvider>
  </ProjectsProvider>
)

// M7-P1 回归：异步配置加载必须绑定项目身份并丢弃过期响应；
// 并发表单编辑不得基于同一份草稿互相覆盖。
describe('useConfig', () => {
  beforeEach(() => {
    window.localStorage.setItem('rf-project', projectA.id)
  })

  test('快速切换项目时，先发出的过期配置响应会被丢弃', async () => {
    const pendingA = deferred<ReturnType<typeof configOf>>()
    installFetchMock(async (path) => {
      if (path === 'projects') return [projectA, projectB]
      if (path === `projects/${projectA.id}/config`) return pendingA.promise
      if (path === `projects/${projectB.id}/config`) return configOf(TEXT_B, 2)
      throw new Error('unknown path ' + path)
    })
    const { result } = renderHook(() => useConfig(), { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(true))

    await act(async () => { result.current.selectProject(projectB.id) })
    await waitFor(() => expect(result.current.config?.text).toBe(TEXT_B))

    // 项目A的响应此刻才到达 —— 不得覆盖项目B的配置与草稿
    await act(async () => { pendingA.resolve(configOf(TEXT_A)) })
    await flush()
    expect(result.current.projectId).toBe(projectB.id)
    expect(result.current.config?.text).toBe(TEXT_B)
    expect(result.current.draft).toBe(TEXT_B)
  })

  test('并发的两次表单编辑不会互相丢失修改', async () => {
    installFetchMock(async (path, init) => {
      if (path === 'projects') return [projectA]
      if (path === `projects/${projectA.id}/config`) return configOf(TEXT_A)
      if (path === `projects/${projectA.id}/edit`) {
        const body = bodyOf(init) as { text: string; changes: { field: string; value: unknown }[] }
        // 模拟服务端：基于请求携带的 text 应用变更
        const change = body.changes[0]
        const applied = change.field === 'pre'
          ? body.text.replace('"mode":"off"', '"mode":"observe"')
          : body.text.replace('}', ',"formal_review":{"enabled":true,"max_rounds":3}}')
        return { text: applied, settings: configOf('').settings }
      }
      throw new Error('unknown path ' + path)
    })
    const { result } = renderHook(() => useConfig(), { wrapper })
    await waitFor(() => expect(result.current.config?.text).toBe(TEXT_A))

    // 两个表单（如 workflow 页两个开关）几乎同时提交编辑
    await act(async () => {
      await Promise.all([
        result.current.edit([{ field: 'pre', value: true }]),
        result.current.edit([{ field: 'formal', value: true }]),
      ])
    })
    // 修复前：两次编辑基于同一草稿，后返回的响应覆盖先返回的 → 丢一次修改
    expect(result.current.draft).toContain('"mode":"observe"')
    expect(result.current.draft).toContain('"formal_review"')
  })

  test('编辑期间切换项目后，过期编辑结果不会写入新项目草稿', async () => {
    const pendingEdit = deferred<{ text: string; settings: ReturnType<typeof configOf>['settings'] }>()
    installFetchMock(async (path) => {
      if (path === 'projects') return [projectA, projectB]
      if (path === `projects/${projectA.id}/config`) return configOf(TEXT_A)
      if (path === `projects/${projectB.id}/config`) return configOf(TEXT_B, 2)
      if (path === `projects/${projectA.id}/edit`) return pendingEdit.promise
      throw new Error('unknown path ' + path)
    })
    const { result } = renderHook(() => useConfig(), { wrapper })
    await waitFor(() => expect(result.current.config?.text).toBe(TEXT_A))

    let editDone: () => void
    const gate = new Promise<void>((r) => { editDone = r })
    let editPromise!: Promise<void>
    await act(async () => {
      editPromise = result.current.edit([{ field: 'pre', value: true }]).then(() => editDone())
    })
    await act(async () => { result.current.selectProject(projectB.id) })
    await waitFor(() => expect(result.current.config?.text).toBe(TEXT_B))

    await act(async () => {
      pendingEdit.resolve({ text: TEXT_A.replace('off', 'observe'), settings: configOf('').settings })
      await gate
      await editPromise
    })
    // 修复前：过期编辑结果覆盖项目B的草稿
    expect(result.current.draft).toBe(TEXT_B)
  })

  test('排队中的编辑属于入队时的项目，不得在切换后应用到新项目', async () => {
    const pendingEdit1 = deferred<{ text: string; settings: ReturnType<typeof configOf>['settings'] }>()
    const editCalls: { path: string; body: Record<string, unknown> }[] = []
    installFetchMock(async (path, init) => {
      if (path === 'projects') return [projectA, projectB]
      if (path === `projects/${projectA.id}/config`) return configOf(TEXT_A)
      if (path === `projects/${projectB.id}/config`) return configOf(TEXT_B, 2)
      if (path.endsWith('/edit')) {
        editCalls.push({ path, body: bodyOf(init) as Record<string, unknown> })
        if (editCalls.length === 1) return pendingEdit1.promise
        return { text: TEXT_A.replace('off', 'observe'), settings: configOf('').settings }
      }
      throw new Error('unknown path ' + path)
    })
    const { result } = renderHook(() => useConfig(), { wrapper })
    await waitFor(() => expect(result.current.config?.text).toBe(TEXT_A))

    let edit1Done!: () => void
    let edit2Promise!: Promise<unknown>
    await act(async () => {
      void result.current.edit([{ field: 'pre', value: true }]).then(edit1Done)
      // 第二次编辑在队列中等待第一次完成；入队时用户仍在项目A
      edit2Promise = result.current.edit([{ field: 'formal', value: true }])
    })
    // 等待中的用户切换到了项目B
    await act(async () => { result.current.selectProject(projectB.id) })
    await waitFor(() => expect(result.current.config?.text).toBe(TEXT_B))

    await act(async () => {
      pendingEdit1.resolve({ text: TEXT_A, settings: configOf('').settings })
      await edit2Promise.catch(() => {})
    })
    // 修复前：队列执行时读取 projectIdRef → 编辑请求打到了项目B。
    // 修复后：切换项目使 generation 变化，队列中的旧编辑在执行前被丢弃 —— 根本不发出。
    expect(editCalls).toHaveLength(1)
    // 项目B的草稿不得被项目A的编辑结果污染
    expect(result.current.draft).toBe(TEXT_B)
  })

  test('refreshProjects 更新权威项目列表（ProjectsProvider 消费者可见）', async () => {
    installFetchMock(async (path) => {
      if (path === 'projects') return [projectA]
      if (path === `projects/${projectA.id}/config`) return configOf(TEXT_A)
      throw new Error('unknown path ' + path)
    })
    const seen: number[] = []
    function Counter() {
      const { projects } = useProjects()
      seen.push(projects.length)
      return null
    }
    const { result } = renderHook(() => useConfig(), {
      wrapper: ({ children }) => (
        <ProjectsProvider><ConfigProvider><Counter />{children}</ConfigProvider></ProjectsProvider>
      ),
    })
    await waitFor(() => expect(result.current.config?.text).toBe(TEXT_A))

    // 服务端新增了项目B；refreshProjects 必须刷新权威列表
    installFetchMock(async (path) => {
      if (path === 'projects') return [projectA, projectB]
      if (path === `projects/${projectA.id}/config`) return configOf(TEXT_A)
      throw new Error('unknown path ' + path)
    })
    await act(async () => { await result.current.refreshProjects() })
    // 修复前：ConfigState 本地 setProjects，ProjectsProvider 的权威列表仍是 1 个项目
    expect(seen.at(-1)).toBe(2)
  })
})
