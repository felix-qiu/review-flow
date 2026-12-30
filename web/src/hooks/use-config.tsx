import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { configApi, type ConfigInfo, type ProjectDetail } from '@/lib/api'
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
  /** 事务化 reload：可绑定发起时的项目 id、generation 与草稿基线；等待期间切换/重载/再编辑则跳过。 */
  reload: (id?: string, tx?: { generation?: number; expectDraft?: string }) => Promise<void>
  edit: (changes: { field: string; value: unknown }[]) => Promise<void>
  refreshProjects: () => Promise<void>
  /** 配置加载世代：每次 loadConfig 递增，用于预览/确认事务绑定。 */
  generation: number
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
  // 项目列表/选中项目的唯一权威来源是 ProjectsProvider；
  // ConfigState 不再复制一份 projects，避免双源漂移（M7-R2 修复）。
  const { projects, projectId, select, refresh: refreshProjectsList } = useProjects()
  const [config, setConfig] = useState<ConfigInfo | null>(null)
  const [draft, setDraftState] = useState('')
  const [loading, setLoading] = useState(false)
  const [confirmAction, setConfirmAction] = useState<(() => void) | null>(null)

  // 用 ref 读取最新 projects/projectId/config/draft，避免回调闭包读到过期值。
  const projectsRef = useRef(projects)
  projectsRef.current = projects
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
  // 异步加载序号（generation）：只接受最新一次加载的响应；
  // 编辑/确认保存入队时绑定 generation，配置重新加载后旧操作失效（M7-R2 修复）。
  const loadSeq = useRef(0)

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

  const reload = useCallback(async (id?: string, tx?: { generation?: number; expectDraft?: string }) => {
    // 事务化 reload：绑定发起时的项目、generation 与草稿基线；
    // 等待期间用户切换项目、发生过重新加载或又编辑了草稿 —— 一律跳过，不得静默丢弃（M7-R3/R3-边界修复）。
    const target = id ?? projectIdRef.current
    const genAtStart = tx?.generation ?? loadSeq.current
    await refreshProjectsList()
    if (projectIdRef.current !== target || loadSeq.current !== genAtStart) return
    if (tx?.expectDraft !== undefined && draftRef.current !== tx.expectDraft) return
    await loadConfig(target)
  }, [refreshProjectsList, loadConfig])

  // 编辑串行化队列：并发编辑必须基于上一次编辑的结果，而不是同一份旧草稿（M7-P1 修复）。
  // 入队时冻结 {项目, revision, binding, 草稿, generation}，执行前与响应后都校验：
  // 项目切换或配置重新加载会使队列中尚未执行的旧编辑失效（M7-R2 修复）。
  const editQueue = useRef<Promise<unknown>>(Promise.resolve())

  const edit = useCallback((changes: { field: string; value: unknown }[]) => {
    // 入队时冻结事务身份 {项目, revision, binding, generation}（而不是执行时再读 ref）；
    // 草稿文本在执行时读取 —— 此时队列中前一次编辑的结果已写入 draftRef，
    // 保证串行编辑基于最新草稿。
    const id = projectIdRef.current
    const current = configRef.current
    const generation = loadSeq.current
    if (!current || !id) return Promise.resolve()
    const run = async () => {
      // 执行前校验：项目已切换或配置已重新加载 —— 旧编辑不得发出。
      if (projectIdRef.current !== id || loadSeq.current !== generation) return
      const result = await configApi.edit(id, {
        revision: current.revision, binding: current.binding, text: draftRef.current, changes,
      })
      // 响应后校验：请求期间切换了项目或重新加载了配置 —— 过期结果不得写入。
      if (projectIdRef.current !== id || loadSeq.current !== generation) return
      updateDraft(result.text)
      setConfig((c) => c ? { ...c, formText: result.text, formSettings: result.settings } : c)
    }
    const next = editQueue.current.then(run, run)
    editQueue.current = next.catch(() => { /* 错误由调用方处理，队列继续 */ })
    return next
  }, [updateDraft])

  const refreshProjects = useCallback(async () => {
    await refreshProjectsList()
  }, [refreshProjectsList])

  return (
    <ConfigContext.Provider value={{
      projects, projectId, selectProject: select, active, config, draft, setDraft,
      dirty, loading, reload, edit, refreshProjects, protect,
      /** 配置加载世代：每次 loadConfig 递增，用于预览/确认事务绑定（M7-R2）。 */
      generation: loadSeq.current,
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
