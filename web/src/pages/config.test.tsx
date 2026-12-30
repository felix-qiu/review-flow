import { describe, expect, test, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ProjectsProvider } from '../hooks/use-projects'
import { ConfigProvider, useConfig } from '../hooks/use-config'
import { ConfigPage } from '../pages/config'
import { projectA, projectB, configOf } from '../test/fixtures'
import { installFetchMock, bodyOf, flush, flushAll, deferred } from '../test/api-mock'

const TEXT = '{"mode":"off"}\n'

function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ProjectsProvider>
      <ConfigProvider>{children}</ConfigProvider>
    </ProjectsProvider>
  )
}

// M7 回归：确认保存的配置必须与用户预览的差异一致。
describe('ConfigPage 保存一致性', () => {
  beforeEach(() => {
    window.localStorage.setItem('rf-project', projectA.id)
  })

  test('差异预览打开期间继续编辑，保存的仍是预览过的内容', async () => {
    const saved: string[] = []
    installFetchMock(async (path, init) => {
      if (path === 'projects') return [projectA]
      if (path === `projects/${projectA.id}/config`) {
        if (init?.method === 'POST') { saved.push(String(bodyOf(init).text)); return {} }
        return configOf(TEXT)
      }
      if (path === `projects/${projectA.id}/diff`) return { patch: '- old\n+ new' }
      throw new Error('unknown path ' + path)
    })
    render(<Providers><ConfigPage /></Providers>)
    const textarea = await screen.findByRole('textbox', { name: '配置文件内容' })
    await userEvent.type(textarea, 'draft-change-1')

    await userEvent.click(screen.getByRole('button', { name: '预览并保存' }))
    expect(await screen.findByText('确认保存')).toBeInTheDocument()

    const previewedDraft = TEXT + 'draft-change-1'

    // 预览打开期间草稿仍可能被程序化修改（fireEvent 绕过指针拦截）；
    // UI 层面 dialog 遮罩会阻止继续输入，快照层则保证即使发生也不进入本次保存。
    fireEvent.change(textarea, { target: { value: previewedDraft + '-more' } })

    await userEvent.click(screen.getByRole('button', { name: '确认保存' }))
    await flush()

    // 修复前：confirm 读取实时 draft，把未预览的 ,"more":2 一并写入
    expect(saved).toEqual([previewedDraft])
  })

  test('预览期间项目切换后，确认保存被拒绝且不写入任何项目', async () => {
    const saved: { path: string; text: string }[] = []
    installFetchMock(async (path, init) => {
      if (path === 'projects') return [projectA, projectB]
      if (path === `projects/${projectA.id}/config`) return configOf(TEXT)
      if (path === `projects/${projectB.id}/config`) return configOf('{"mode":"off","name":"B"}\n', 2)
      if (path === `projects/${projectA.id}/diff`) return { patch: '- old\n+ new' }
      if (path.endsWith('/config') && init?.method === 'POST') {
        saved.push({ path, text: String(bodyOf(init).text) })
        return {}
      }
      throw new Error('unknown path ' + path)
    })
    function Switcher() {
      const { projects, selectProject } = useConfig()
      return <button onClick={() => selectProject(projects[1].id)}>switch</button>
    }
    render(<Providers><ConfigPage /><Switcher /></Providers>)
    const textarea = await screen.findByRole('textbox', { name: '配置文件内容' })
    await userEvent.type(textarea, 'draft-change-1')

    await userEvent.click(screen.getByRole('button', { name: '预览并保存' }))
    expect(await screen.findByText('确认保存')).toBeInTheDocument()

    // 预览打开期间切换到了项目B（dialog 遮罩 pointer-events:none，用 fireEvent 绕过）
    fireEvent.click(screen.getByText('switch'))
    await flush()

    await userEvent.click(screen.getByRole('button', { name: '确认保存' }))
    await flush()

    // 修复前：confirm 用实时 active/config —— 把项目A预览的差异写进了项目B。
    // 断言实际写入请求数为零（fetch 层），而不仅是 mock 数组为空。
    const postConfigCalls = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls
      .filter(([url, init]) => String(url).includes('/config') && (init as RequestInit)?.method === 'POST')
    expect(saved).toEqual([])
    expect(postConfigCalls).toHaveLength(0)
  })

  test('预览期间配置被重新加载（revision 变化）后，确认保存被拒绝', async () => {
    const saved: string[] = []
    installFetchMock(async (path, init) => {
      if (path === 'projects') return [projectA]
      if (path === `projects/${projectA.id}/config`) {
        if (init?.method === 'POST') { saved.push(String(bodyOf(init).text)); return {} }
        return configOf(TEXT)
      }
      if (path === `projects/${projectA.id}/diff`) return { patch: '- old\n+ new' }
      throw new Error('unknown path ' + path)
    })
    function Reload() {
      const { reload } = useConfig()
      return <button onClick={() => void reload()}>reload</button>
    }
    render(<Providers><ConfigPage /><Reload /></Providers>)
    installFetchMock(async (path, init) => {
      if (path === 'projects') return [projectA]
      if (path === `projects/${projectA.id}/config`) {
        if (init?.method === 'POST') { saved.push(String(bodyOf(init).text)); return {} }
        return configOf(TEXT, 2)
      }
      if (path === `projects/${projectA.id}/diff`) return { patch: '- old\n+ new' }
      throw new Error('unknown path ' + path)
    })
    const textarea = await screen.findByRole('textbox', { name: '配置文件内容' })
    await userEvent.type(textarea, 'draft-change-1')

    await userEvent.click(screen.getByRole('button', { name: '预览并保存' }))
    expect(await screen.findByText('确认保存')).toBeInTheDocument()

    // 预览期间外部修改了配置文件并重新加载（revision 1 → 2）
    fireEvent.click(screen.getByText('reload'))

    await userEvent.click(screen.getByRole('button', { name: '确认保存' }))
    await flush()

    // 保存必须基于预览时的 revision；过期确认不得写入（实际 POST 请求数为零）
    expect(saved).toEqual([])
    const postConfigCalls = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls
      .filter(([url, init]) => String(url).includes('/config') && (init as RequestInit)?.method === 'POST')
    expect(postConfigCalls).toHaveLength(0)
  })

  test('保存响应延迟期间切换项目，新项目的未保存草稿不得被保存后的 reload 清空', async () => {
    const pendingSave = deferred<Record<string, never>>()
    installFetchMock(async (path, init) => {
      if (path === 'projects') return [projectA, projectB]
      if (path === `projects/${projectA.id}/config`) {
        if (init?.method === 'POST') return pendingSave.promise
        return configOf(TEXT)
      }
      if (path === `projects/${projectB.id}/config`) return configOf('{"mode":"off","name":"B"}\n', 2)
      if (path === `projects/${projectA.id}/diff`) return { patch: '- old\n+ new' }
      throw new Error('unknown path ' + path)
    })
    function Switcher() {
      const { projects, selectProject } = useConfig()
      return <button onClick={() => selectProject(projects[1].id)}>switch</button>
    }
    render(<Providers><ConfigPage /><Switcher /></Providers>)
    const textareaA = await screen.findByRole('textbox', { name: '配置文件内容' })
    await userEvent.type(textareaA, 'draft-A')

    await userEvent.click(screen.getByRole('button', { name: '预览并保存' }))
    await userEvent.click(await screen.findByRole('button', { name: '确认保存' }))

    // 保存响应未到：用户关闭对话框（保存请求仍在途），切换到项目B并产生未保存草稿
    await userEvent.click(screen.getByRole('button', { name: '取消' }))
    fireEvent.click(screen.getByText('switch'))
    const textareaB = await screen.findByRole('textbox', { name: '配置文件内容' })
    await userEvent.type(textareaB, 'draft-B')
    const draftB = '{"mode":"off","name":"B"}\ndraft-B'

    // 项目A的保存响应此刻才到达；随后的 reload 不得清空B的草稿
    await act(async () => { pendingSave.resolve({}) })
    await flushAll()
    expect(screen.getByRole('textbox', { name: '配置文件内容' })).toHaveValue(draftB)
  })

  test('A→B→A 后旧保存响应返回，不得清空重新编辑的草稿', async () => {
    const pendingSave = deferred<Record<string, never>>()
    installFetchMock(async (path, init) => {
      if (path === 'projects') return [projectA, projectB]
      if (path === `projects/${projectA.id}/config`) {
        if (init?.method === 'POST') return pendingSave.promise
        return configOf(TEXT)
      }
      if (path === `projects/${projectB.id}/config`) return configOf('{"mode":"off","name":"B"}\n', 2)
      if (path === `projects/${projectA.id}/diff`) return { patch: '- old\n+ new' }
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
    render(<Providers><ConfigPage /><Switcher /></Providers>)
    const textareaA = await screen.findByRole('textbox', { name: '配置文件内容' })
    await userEvent.type(textareaA, 'draft-A')

    await userEvent.click(screen.getByRole('button', { name: '预览并保存' }))
    await userEvent.click(await screen.findByRole('button', { name: '确认保存' }))

    // 保存在途：关闭对话框，A→B→A，回到A后重新编辑
    await userEvent.click(screen.getByRole('button', { name: '取消' }))
    fireEvent.click(screen.getByText('to-b'))
    fireEvent.click(screen.getByText('to-a'))
    const textareaAgain = await screen.findByRole('textbox', { name: '配置文件内容' })
    await userEvent.type(textareaAgain, '-reedited')
    const reedited = TEXT + '-reedited'

    // 旧保存响应此刻才返回 —— 不得清空重新编辑的草稿
    await act(async () => { pendingSave.resolve({}) })
    await flushAll()
    // 修复前：reload 以响应返回时刻的 generation 为基线（而非 diff.generation）→ 守卫通过 → 清空
    expect(screen.getByRole('textbox', { name: '配置文件内容' })).toHaveValue(reedited)
  })

  test('同一项目保存期间产生的新编辑不得被保存回调的 reload 覆盖', async () => {
    const pendingSave = deferred<Record<string, never>>()
    installFetchMock(async (path, init) => {
      if (path === 'projects') return [projectA]
      if (path === `projects/${projectA.id}/config`) {
        if (init?.method === 'POST') return pendingSave.promise
        return configOf(TEXT)
      }
      if (path === `projects/${projectA.id}/diff`) return { patch: '- old\n+ new' }
      throw new Error('unknown path ' + path)
    })
    render(<Providers><ConfigPage /></Providers>)
    const textarea = await screen.findByRole('textbox', { name: '配置文件内容' })
    await userEvent.type(textarea, 'draft-A')

    await userEvent.click(screen.getByRole('button', { name: '预览并保存' }))
    await userEvent.click(await screen.findByRole('button', { name: '确认保存' }))

    // 保存在途：关闭对话框，继续在同一项目上编辑
    await userEvent.click(screen.getByRole('button', { name: '取消' }))
    await userEvent.type(screen.getByRole('textbox', { name: '配置文件内容' }), '-more')
    const withMore = TEXT + 'draft-A-more'

    // 保存响应返回 —— reload 不得丢弃保存期间的新编辑
    await act(async () => { pendingSave.resolve({}) })
    await flushAll()
    // 修复前：reload 无条件执行 → 草稿被重置为已保存的文件内容，新编辑静默丢失
    expect(screen.getByRole('textbox', { name: '配置文件内容' })).toHaveValue(withMore)
  })
})
