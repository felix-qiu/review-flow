import { describe, expect, test, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ProjectsProvider } from '../hooks/use-projects'
import { ConfigProvider } from '../hooks/use-config'
import { TasksPage } from '../pages/tasks'
import { projectA, configOf, taskInfo } from '../test/fixtures'
import { installFetchMock, bodyOf, flush } from '../test/api-mock'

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
})
