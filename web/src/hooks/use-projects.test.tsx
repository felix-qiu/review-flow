import { describe, expect, test } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ProjectsProvider, useProjects } from './use-projects'
import { projectA, projectB } from '../test/fixtures'
import { installFetchMock, flush } from '../test/api-mock'

// M7-P2 回归：useProjects 必须是全局唯一状态源。
// 侧边栏切换项目后，其它消费方（如审核记录页）必须立即看到同一 projectId。
describe('useProjects 单一状态源', () => {
  test('两个消费组件共享同一 projectId，切换后同步', async () => {
    installFetchMock(async (path) => {
      if (path === 'projects') return [projectA, projectB]
      throw new Error('unknown path ' + path)
    })
    const seen: string[] = []
    function Consumer({ tag }: { tag: string }) {
      const { projects, projectId, select } = useProjects()
      seen.push(`${tag}:${projectId}:${projects.length}`)
      return <button onClick={() => select(projectB.id)}>{tag}-select</button>
    }
    render(
      <ProjectsProvider>
        <Consumer tag="sidebar" />
        <Consumer tag="history" />
      </ProjectsProvider>,
    )
    await flush()
    // 初始加载后两边都应看到 2 个项目和同一个选中项目
    expect(seen).toContain(`sidebar:${projectA.id}:2`)
    expect(seen).toContain(`history:${projectA.id}:2`)

    await act(async () => { await userEvent.click(screen.getByText('sidebar-select')) })
    // 切换后 history 消费方也必须看到项目B（修复前：仍是项目A）
    expect(seen).toContain(`history:${projectB.id}:2`)
  })
})
