import { describe, expect, test, vi, beforeEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ProjectsProvider } from '../hooks/use-projects'
import { ConfigProvider, useConfig } from '../hooks/use-config'
import { TasksPage } from '../pages/tasks'
import { projectA, projectB, configOf, taskInfo } from '../test/fixtures'
import type { TaskInfo } from '@/lib/api'
import { installFetchMock, bodyOf, flush, flushAll, deferred } from '../test/api-mock'

const TASK_A = 'c'.repeat(32)
const TASK_B = 'd'.repeat(32)

function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ProjectsProvider>
      <ConfigProvider>{children}</ConfigProvider>
    </ProjectsProvider>
  )
}

// M7-P1 回归：任务覆盖必须作用于「已查询出的任务」，而不是输入框里随时可变的文本。
describe('TasksPage 任务覆盖', () => {
  beforeEach(() => {
    window.localStorage.setItem('rf-project', projectA.id)
    const overrides: { id: string; change: unknown }[] = []
    installFetchMock(async (path, init) => {
      if (path === 'projects') return [projectA]
      if (path === `projects/${projectA.id}/config`) return configOf('{"mode":"off"}\n')
      if (path === `projects/${projectA.id}/task`) {
        const body = bodyOf(init)
        if (body.change) { overrides.push({ id: String(body.id), change: body.change }); return { updated: true } }
        return { ...taskInfo, id: String(body.id) }
      }
      throw new Error('unknown path ' + path)
    })
  })

  test('查询任务A后修改输入框，再切换覆盖仍作用于任务A', async () => {
    render(<Providers><TasksPage /></Providers>)
    const input = screen.getByPlaceholderText('32 位 Task ID')
    await userEvent.type(input, TASK_A)
    await userEvent.click(screen.getByRole('button', { name: '查询任务' }))
    expect(await screen.findByText(TASK_A)).toBeInTheDocument()

    // 用户随后在输入框输入了另一个任务 ID（尚未查询）
    await userEvent.clear(input)
    await userEvent.type(input, TASK_B)

    // 在任务A的卡片上切换覆盖
    await userEvent.click(screen.getByRole('combobox', { name: 'pre 任务覆盖' }))
    await userEvent.click(await screen.findByRole('option', { name: 'OFF' }))
    await flush()

    // 修复前：override 以输入框里的 TASK_B 发出 → 修改错误任务
    const calls = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls
      .map(([, init]) => bodyOf(init as RequestInit | undefined))
      .filter((b: Record<string, unknown>) => b.change)
    expect(calls).toHaveLength(1)
    expect(calls[0].id).toBe(TASK_A)
  })

  test('切换项目后旧任务卡片不展示，覆盖请求不会跨项目发出', async () => {
    const overrides: { id: string }[] = []
    installFetchMock(async (path, init) => {
      if (path === 'projects') return [projectA, projectB]
      if (path === `projects/${projectA.id}/config`) return configOf('{"mode":"off","name":"A"}\n')
      if (path === `projects/${projectB.id}/config`) return configOf('{"mode":"off","name":"B"}\n', 2)
      if (path === `projects/${projectA.id}/task`) {
        const body = bodyOf(init)
        if (body.change) { overrides.push({ id: String(body.id) }); return { updated: true } }
        return { ...taskInfo, id: String(body.id) }
      }
      throw new Error('unknown path ' + path)
    })
    function Switcher() {
      const { projects, selectProject } = useConfig()
      return <button onClick={() => selectProject(projects[1].id)}>switch</button>
    }
    render(<Providers><TasksPage /><Switcher /></Providers>)
    const input = screen.getByPlaceholderText('32 位 Task ID')
    await userEvent.type(input, TASK_A)
    await userEvent.click(screen.getByRole('button', { name: '查询任务' }))
    expect(await screen.findByText(TASK_A)).toBeInTheDocument()

    // 切换到项目B：旧项目的任务卡片不得残留
    await userEvent.click(screen.getByText('switch'))
    await flushAll()
    expect(screen.queryByText(TASK_A)).not.toBeInTheDocument()

    // 即使卡片被强制渲染，覆盖也不得把项目A的任务发到项目B的端点
    expect(overrides).toEqual([])
  })

  test('切项目后迟到的查询响应不会把旧项目任务卡片重新挂回', async () => {
    const pendingQuery = deferred<TaskInfo>()
    installFetchMock(async (path, init) => {
      if (path === 'projects') return [projectA, projectB]
      if (path === `projects/${projectA.id}/config`) return configOf('{"mode":"off","name":"A"}\n')
      if (path === `projects/${projectB.id}/config`) return configOf('{"mode":"off","name":"B"}\n', 2)
      if (path === `projects/${projectA.id}/task`) {
        const body = bodyOf(init)
        if (body.change) return { updated: true }
        return pendingQuery.promise // 首次查询响应慢
      }
      throw new Error('unknown path ' + path)
    })
    function Switcher() {
      const { projects, selectProject } = useConfig()
      return <button onClick={() => selectProject(projects[1].id)}>switch</button>
    }
    render(<Providers><TasksPage /><Switcher /></Providers>)
    const input = screen.getByPlaceholderText('32 位 Task ID')
    await userEvent.type(input, TASK_A)
    await userEvent.click(screen.getByRole('button', { name: '查询任务' }))

    // 响应未到时已切到项目B（卡片先被清空）
    await userEvent.click(screen.getByText('switch'))
    await flushAll()
    expect(screen.queryByText(TASK_A)).not.toBeInTheDocument()

    // 迟到的项目A查询响应此刻才到达 —— 不得把旧卡片重新挂回项目B页面
    await act(async () => { pendingQuery.resolve({ ...taskInfo, id: TASK_A }) })
    await flushAll()
    expect(screen.queryByText(TASK_A)).not.toBeInTheDocument()
  })

  test('A→B→A 后迟到的旧查询响应不得更新当前卡片（ABA）', async () => {
    const pendingA1 = deferred<TaskInfo>()
    installFetchMock(async (path, init) => {
      if (path === 'projects') return [projectA, projectB]
      if (path === `projects/${projectA.id}/config`) return configOf('{"mode":"off","name":"A"}\n')
      if (path === `projects/${projectB.id}/config`) return configOf('{"mode":"off","name":"B"}\n', 2)
      if (path === `projects/${projectA.id}/task`) {
        const body = bodyOf(init)
        if (body.change) return { updated: true }
        // 首次A查询响应慢；后续查询立即返回新任务
        return pendingA1.promise
      }
      throw new Error('unknown path ' + path)
    })
    function Switcher() {
      const { projects, selectProject } = useConfig()
      return (
        <>
          <button onClick={() => selectProject(projects[1].id)}>to-b</button>
          <button onClick={() => selectProject(projects[0].id)}>to-a</button>
        </>
      )
    }
    render(<Providers><TasksPage /><Switcher /></Providers>)
    const input = screen.getByPlaceholderText('32 位 Task ID')
    await userEvent.type(input, TASK_A)
    await userEvent.click(screen.getByRole('button', { name: '查询任务' }))

    // A→B→A 快速切换（期间未完成任何新查询）
    await userEvent.click(screen.getByText('to-b'))
    await userEvent.click(screen.getByText('to-a'))
    await flushAll()

    // 过期的首次A响应此刻才到达 —— 不得更新当前卡片
    await act(async () => { pendingA1.resolve({ ...taskInfo, id: TASK_A }) })
    await flushAll()
    expect(screen.queryByText(TASK_A)).not.toBeInTheDocument()
  })
})
