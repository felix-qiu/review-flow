import { useCallback, useEffect, useState } from 'react'
import { api, type ProjectDetail } from '@/lib/api'

export function useProjects() {
  const [projects, setProjects] = useState<ProjectDetail[]>([])
  const [projectId, setProjectId] = useState<string>(
    () => localStorage.getItem('rf-project') ?? ''
  )
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    try {
      const list = await api<ProjectDetail[]>('projects')
      setProjects(list)
      if (!list.some((p) => p.id === projectId)) {
        setProjectId(list[0]?.id ?? '')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [projectId])

  useEffect(() => {
    void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const select = useCallback((id: string) => {
    setProjectId(id)
    localStorage.setItem('rf-project', id)
  }, [])

  return { projects, projectId, select, error, refresh }
}
