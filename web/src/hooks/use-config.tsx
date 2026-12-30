import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { configApi, projectsApi, type ConfigInfo, type ProjectDetail } from '@/lib/api'
import { useProjects } from '@/hooks/use-projects'

type ConfigContextValue = {
  projects: ProjectDetail[]
  projectId: string
  selectProject: (id: string) => void
  active: ProjectDetail | undefined
  config: ConfigInfo | null
  draft: string
  setDraft: (text: string) => void
  dirty: boolean
  loading: boolean
  reload: () => Promise<void>
  edit: (changes: { field: string; value: unknown }[]) => Promise<void>
  refreshProjects: () => Promise<void>
}

const ConfigContext = createContext<ConfigContextValue | null>(null)

export function ConfigProvider({ children }: { children: React.ReactNode }) {
  const { projects: initial, projectId, select } = useProjects()
  const [projects, setProjects] = useState<ProjectDetail[]>(initial as ProjectDetail[])
  const [config, setConfig] = useState<ConfigInfo | null>(null)
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => { setProjects(initial as ProjectDetail[]) }, [initial])

  const active: ProjectDetail | undefined = projects.find((p) => p.id === projectId)
  const dirty = Boolean(config && draft !== config.text)

  const loadConfig = useCallback(async (id: string) => {
    setConfig(null)
    setDraft('')
    if (!id) return
    const entry = projects.find((p) => p.id === id)
    if (entry?.compatibility !== 'ready') return
    setLoading(true)
    try {
      const info = await configApi.get(id)
      setConfig(info)
      setDraft(info.text)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [projects])

  useEffect(() => { void loadConfig(projectId) }, [projectId, loadConfig])

  const reload = useCallback(async () => {
    setProjects((await projectsApi.list()) as ProjectDetail[])
    await loadConfig(projectId)
    toast.success('已重新加载本地配置。')
  }, [projectId, loadConfig])

  const edit = useCallback(async (changes: { field: string; value: unknown }[]) => {
    if (!config || !projectId) return
    const result = await configApi.edit(projectId, {
      revision: config.revision, binding: config.binding, text: draft, changes,
    })
    setDraft(result.text)
    setConfig((c) => c ? { ...c, formText: result.text, formSettings: result.settings } : c)
  }, [config, projectId, draft])

  const refreshProjects = useCallback(async () => {
    setProjects((await projectsApi.list()) as ProjectDetail[])
  }, [])

  return (
    <ConfigContext.Provider value={{
      projects, projectId, selectProject: select, active, config, draft, setDraft,
      dirty, loading, reload, edit, refreshProjects,
    }}>
      {children}
    </ConfigContext.Provider>
  )
}

export function useConfig() {
  const value = useContext(ConfigContext)
  if (!value) throw new Error('useConfig must be used within ConfigProvider')
  return value
}

export const toolNames: Record<string, string> = {
  pre: 'PR 前审核', formal: 'PR 后正式审核', verifier: 'Verifier',
  codex: 'Codex', pi: 'Pi', agv: 'Antigravity',
}

export const compatibilityLabels: Record<string, { label: string; tone: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  ready: { label: '已绑定', tone: 'default' },
  unbound: { label: '待绑定配置', tone: 'secondary' },
  unsupported: { label: '未接入', tone: 'destructive' },
  missing: { label: '仓库不可用', tone: 'destructive' },
}
