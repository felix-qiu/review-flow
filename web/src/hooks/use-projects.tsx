import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api, type ProjectDetail } from '@/lib/api'

type ProjectsContextValue = {
  projects: ProjectDetail[]
  projectId: string
  select: (id: string) => void
  error: string
  refresh: () => Promise<void>
}

const ProjectsContext = createContext<ProjectsContextValue | null>(null)

/**
 * 全局项目状态的唯一来源。所有需要项目列表 / 选中项目的组件
 * （侧边栏、配置上下文、审核记录页等）都必须消费同一份状态，
 * 避免各自独立请求与本地 projectId 漂移（M7-P1 修复）。
 */
export function ProjectsProvider({ children }: { children: React.ReactNode }) {
  const [projects, setProjects] = useState<ProjectDetail[]>([])
  const [projectId, setProjectId] = useState<string>(
    () => localStorage.getItem('rf-project') ?? ''
  )
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    try {
      const list = await api<ProjectDetail[]>('projects')
      setProjects(list)
      setProjectId((current) => {
        if (current && list.some((p) => p.id === current)) return current
        return list[0]?.id ?? ''
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const select = useCallback((id: string) => {
    setProjectId(id)
    localStorage.setItem('rf-project', id)
  }, [])

  return (
    <ProjectsContext.Provider value={{ projects, projectId, select, error, refresh }}>
      {children}
    </ProjectsContext.Provider>
  )
}

export function useProjects() {
  const value = useContext(ProjectsContext)
  if (!value) throw new Error('useProjects must be used within ProjectsProvider')
  return value
}
