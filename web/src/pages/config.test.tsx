import { describe, expect, test, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ProjectsProvider } from '../hooks/use-projects'
import { ConfigProvider } from '../hooks/use-config'
import { ConfigPage } from '../pages/config'
import { projectA, configOf } from '../test/fixtures'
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
})
