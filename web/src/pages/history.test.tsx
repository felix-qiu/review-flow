import { describe, expect, test } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ProjectsProvider } from '../hooks/use-projects'
import { ConfigProvider, useConfig } from '../hooks/use-config'
import { HistoryPage } from '../pages/history'
import { projectA, projectB, taskRow, taskDetail } from '../test/fixtures'
import { installFetchMock, flushAll, deferred } from '../test/api-mock'

function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ProjectsProvider>
      <ConfigProvider>{children}</ConfigProvider>
    </ProjectsProvider>
  )
}

// M7-P1 回归：history 页不得因 detail 参与依赖数组而无限刷新，
// 且必须消费全局项目状态（切换项目后立即跟随）。
describe('HistoryPage', () => {
  test('选中详情后列表请求有界，不会形成刷新循环', async () => {
    window.localStorage.setItem('rf-project', projectA.id)
    let listCalls = 0
    let detailCalls = 0
    installFetchMock(async (path, init) => {
      if (path === 'projects') return [projectA]
      if (path === `projects/${projectA.id}/config`) throw new Error('unbound')
      if (path === `projects/${projectA.id}/history` && init?.method !== 'POST') {
        listCalls++
        if (listCalls >= 6) return deferred<never>().promise // 打断潜在死循环
        return [taskRow]
      }
      if (path === `projects/${projectA.id}/history`) {
        detailCalls++
        return { ...taskDetail, id: String(bodyId(init)) }
      }
      throw new Error('unknown path ' + path)
    })
    render(<Providers><HistoryPage /></Providers>)
    await screen.findByText('c'.repeat(32))
    const before = listCalls
    await userEvent.click(screen.getByText('c'.repeat(32)))
    await flushAll()
    expect(detailCalls).toBeGreaterThan(0)
    // 修复前：detail 变化 → refresh 重建 → effect 重跑 → 无限 list+detail 请求
    expect(listCalls - before).toBeLessThanOrEqual(2)
  })

  test('切换项目后立即跟随全局选中项目', async () => {
    window.localStorage.setItem('rf-project', projectA.id)
    const seenProjects: string[] = []
    installFetchMock(async (path, init) => {
      if (path === 'projects') return [projectA, projectB]
      if (path.endsWith('/config')) throw new Error('unbound')
      if (path.endsWith('/history') && init?.method !== 'POST') {
        seenProjects.push(path.split('/')[1])
        return path.includes(projectA.id) ? [taskRow] : []
      }
      if (path.endsWith('/history')) return taskDetail
      throw new Error('unknown path ' + path)
    })
    function Switcher() {
      const { projects, selectProject } = useConfig()
      return <button onClick={() => selectProject(projects[1].id)}>switch</button>
    }
    render(<Providers><Switcher /><HistoryPage /></Providers>)
    await screen.findByText('c'.repeat(32))
    await act(async () => { await userEvent.click(screen.getByText('switch')) })
    await flushAll()
    // 修复前：history 使用独立 useProjects 实例，projectId 冻结在挂载时的项目A
    expect(seenProjects.at(-1)).toBe(projectB.id)
  })
})

function bodyId(init?: RequestInit) {
  return (JSON.parse(String(init?.body)) as { id: string }).id
}
