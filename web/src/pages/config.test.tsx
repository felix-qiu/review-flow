import { describe, expect, test, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ProjectsProvider } from '../hooks/use-projects'
import { ConfigProvider, useConfig } from '../hooks/use-config'
import { ConfigPage } from '../pages/config'
import { projectA, projectB, configOf } from '../test/fixtures'
import { installFetchMock, bodyOf, flush } from '../test/api-mock'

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
      if (path.endsWith('/save')) {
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

    // 修复前：confirm 用实时 active/config —— 把项目A预览的差异写进了项目B
    expect(saved).toEqual([])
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

    // 保存必须基于预览时的 revision；过期确认不得写入
    expect(saved).toEqual([])
  })
})
