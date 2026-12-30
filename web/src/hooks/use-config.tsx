import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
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
  /** 有未保存草稿时先弹确认框，确认后执行 action（对齐旧版 protectDraft）。 */
  protect: (action: () => void) => void
}

const ConfigContext = createContext<ConfigContextValue | null>(null)

export function ConfigProvider({ children }: { children: React.ReactNode }) {
  const { projects: initial, projectId, select } = useProjects()
  const [projects, setProjects] = useState<ProjectDetail[]>(initial as ProjectDetail[])
  const [config, setConfig] = useState<ConfigInfo | null>(null)
  const [draft, setDraftState] = useState('')
  const [loading, setLoading] = useState(false)
  const [confirmAction, setConfirmAction] = useState<(() => void) | null>(null)

  // 用 ref 读取最新 projects，避免 loadConfig 依赖 projects 导致 effect 重跑清空草稿。
  const projectsRef = useRef(initial as ProjectDetail[])
  projectsRef.current = initial as ProjectDetail[]

  useEffect(() => { setProjects(initial as ProjectDetail[]) }, [initial])

  const active: ProjectDetail | undefined = projects.find((p) => p.id === projectId)
  const dirty = Boolean(config && draft !== config.text)

  const loadConfig = useCallback(async (id: string) => {
    setConfig(null)
    setDraftState('')
    if (!id) return
    const entry = projectsRef.current.find((p) => p.id === id)
    if (entry?.compatibility !== 'ready') return
    setLoading(true)
    try {
      const info = await configApi.get(id)
      setConfig(info)
      setDraftState(info.text)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void loadConfig(projectId) }, [projectId, loadConfig])

  // 浏览器会把 textarea value 归一为 LF；CRLF 文件需写回 CRLF，否则一打开就是假 dirty（对齐旧版）。
  const setDraft = useCallback((value: string) => {
    const saved = config?.text ?? ''
    setDraftState(saved.includes('\r\n') && !saved.replaceAll('\r\n', '').includes('\n')
      ? value.replaceAll('\n', '\r\n')
      : value)
  }, [config?.text])

  // 有未保存草稿时拦截刷新/关闭（对齐旧版 beforeunload）。
  useEffect(() => {
    if (!dirty) return
    const handler = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

  const protect = useCallback((action: () => void) => {
    if (config && draft !== config.text) setConfirmAction(() => action)
    else action()
  }, [config, draft])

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
    setDraftState(result.text)
    setConfig((c) => c ? { ...c, formText: result.text, formSettings: result.settings } : c)
  }, [config, projectId, draft])

  const refreshProjects = useCallback(async () => {
    setProjects((await projectsApi.list()) as ProjectDetail[])
  }, [])

  return (
    <ConfigContext.Provider value={{
      projects, projectId, selectProject: select, active, config, draft, setDraft,
      dirty, loading, reload, edit, refreshProjects, protect,
    }}>
      {children}
      <Dialog open={Boolean(confirmAction)} onOpenChange={(open) => !open && setConfirmAction(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>有未保存的修改</DialogTitle>
            <DialogDescription>继续操作会丢弃当前项目的配置草稿。</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmAction(null)}>留在当前页</Button>
            <Button
              variant="destructive"
              onClick={() => { const action = confirmAction; setConfirmAction(null); action?.() }}
            >
              丢弃草稿并继续
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
