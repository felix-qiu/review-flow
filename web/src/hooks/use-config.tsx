import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { configApi, projectsApi, type ConfigInfo, type ProjectDetail } from '@/lib/api'
import { ProjectsProvider, useProjects } from '@/hooks/use-projects'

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
  // ConfigProvider 是组合根：全局项目状态的唯一 Provider 挂在最外层，
  // 内部组件与其消费者（侧边栏、审核记录页等）读取同一份上下文。
  return (
    <ProjectsProvider>
      <ConfigState>{children}</ConfigState>
    </ProjectsProvider>
  )
}

function ConfigState({ children }: { children: React.ReactNode }) {
  const { projects: initial, projectId, select } = useProjects()
  const [projects, setProjects] = useState<ProjectDetail[]>(initial)
  const [config, setConfig] = useState<ConfigInfo | null>(null)
  const [draft, setDraftState] = useState('')
  const [loading, setLoading] = useState(false)
  const [confirmAction, setConfirmAction] = useState<(() => void) | null>(null)

  // 用 ref 读取最新 projects/projectId/config/draft，避免回调闭包读到过期值。
  const projectsRef = useRef(initial)
  projectsRef.current = initial
  const projectIdRef = useRef(projectId)
  projectIdRef.current = projectId
  const configRef = useRef(config)
  configRef.current = config
  const draftRef = useRef(draft)
  // 统一写入入口：同步维护 ref，保证串行队列里的下一次编辑能立即读到最新草稿。
  const updateDraft = useCallback((value: string) => {
    draftRef.current = value
    setDraftState(value)
  }, [])
  // 异步加载序号：只接受最新一次加载的响应，丢弃过期项目配置（M7-P1 修复）。
  const loadSeq = useRef(0)

  useEffect(() => { setProjects(initial) }, [initial])

  const active: ProjectDetail | undefined = projects.find((p) => p.id === projectId)
  const dirty = Boolean(config && draft !== config.text)

  const loadConfig = useCallback(async (id: string) => {
    const seq = ++loadSeq.current
    setConfig(null)
    updateDraft('')
    if (!id) return
    const entry = projectsRef.current.find((p) => p.id === id)
    if (entry?.compatibility !== 'ready') return
    setLoading(true)
    try {
      const info = await configApi.get(id)
      // 响应到达前项目已切换或已有更新的加载 —— 丢弃过期响应，不得写入状态。
      if (seq !== loadSeq.current || projectIdRef.current !== id) return
      setConfig(info)
      updateDraft(info.text)
    } catch (e) {
      if (seq !== loadSeq.current || projectIdRef.current !== id) return
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      if (seq === loadSeq.current && projectIdRef.current === id) setLoading(false)
    }
  }, [])

  // 项目列表是异步到达的：首次挂载时可能还查不到 active 项目，
  // 因此在项目就绪状态变化后重试加载（否则已保存过 rf-project 的浏览器永远加载不到配置）。
  const activeCompatibility = projects.find((p) => p.id === projectId)?.compatibility
  useEffect(() => { void loadConfig(projectId) }, [projectId, activeCompatibility, loadConfig])

  // 浏览器会把 textarea value 归一为 LF；CRLF 文件需写回 CRLF，否则一打开就是假 dirty（对齐旧版）。
  const setDraft = useCallback((value: string) => {
    const saved = config?.text ?? ''
    updateDraft(saved.includes('\r\n') && !saved.replaceAll('\r\n', '').includes('\n')
      ? value.replaceAll('\n', '\r\n')
      : value)
  }, [config?.text, updateDraft])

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
    setProjects(await projectsApi.list())
    await loadConfig(projectId)
  }, [projectId, loadConfig])

  // 编辑串行化队列：并发编辑必须基于上一次编辑的结果，而不是同一份旧草稿（M7-P1 修复）。
  const editQueue = useRef<Promise<unknown>>(Promise.resolve())

  const edit = useCallback((changes: { field: string; value: unknown }[]) => {
    const run = async () => {
      const id = projectIdRef.current
      const current = configRef.current
      if (!current || !id) return
      const result = await configApi.edit(id, {
        revision: current.revision, binding: current.binding, text: draftRef.current, changes,
      })
      // 编辑请求期间切换了项目 —— 过期结果不得写入新项目的草稿。
      if (projectIdRef.current !== id) return
      updateDraft(result.text)
      setConfig((c) => c ? { ...c, formText: result.text, formSettings: result.settings } : c)
    }
    const next = editQueue.current.then(run, run)
    editQueue.current = next.catch(() => { /* 错误由调用方处理，队列继续 */ })
    return next
  }, [])

  const refreshProjects = useCallback(async () => {
    setProjects(await projectsApi.list())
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
