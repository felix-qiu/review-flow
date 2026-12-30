import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { taskApi, type TaskInfo } from '@/lib/api'
import { statusTone, zh } from '@/lib/labels'
import { useConfig } from '@/hooks/use-config'

export function TasksPage() {
  const { active, config, dirty } = useConfig()
  const [taskId, setTaskId] = useState('')
  // 查询结果绑定项目身份 + 请求序号：切换项目后旧任务卡片不残留，
  // 过期响应不得展示，覆盖请求不得跨项目发出（M7-R2 修复）。
  const [task, setTask] = useState<(TaskInfo & { projectId: string }) | null>(null)
  const [busy, setBusy] = useState(false)
  const taskSeq = useRef(0)
  const projectIdRef = useRef(active?.id)
  projectIdRef.current = active?.id
  const spec = config?.formSettings ?? config?.settings

  // 项目切换或配置绑定变化时：使在途查询/覆盖失效（递增序号）、清空旧卡片与 busy。
  // 不递增序号的话，A→B→A 后旧响应会重新通过双重校验（M7-R3 修复）。
  useEffect(() => {
    taskSeq.current++
    setTask(null)
    setBusy(false)
  }, [active?.id, config?.binding])

  const query = async (id: string) => {
    if (!active || !config) {
      toast.error('当前项目配置不可用，请先在「项目管理」完成配置绑定。')
      return
    }
    if (!/^[a-f0-9]{32}$/.test(id)) { toast.error('请输入 32 位 Task ID。'); return }
    const projectId = active.id
    const revision = config.revision
    const binding = config.binding
    const seq = ++taskSeq.current
    setBusy(true)
    try {
      const info = await taskApi.get(projectId, { revision, binding, id })
      // 响应期间已切换项目或发起了更新的查询 —— 过期结果不得展示。
      if (seq !== taskSeq.current || projectIdRef.current !== projectId) return
      setTask({ ...info, projectId })
    } catch (e) {
      if (seq === taskSeq.current) toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      if (seq === taskSeq.current) setBusy(false)
    }
  }

  const override = async (role: string, choice: string) => {
    if (!active || !config) {
      toast.error('当前项目配置不可用，请先在「项目管理」完成配置绑定。')
      return
    }
    // 覆盖必须作用于已查询出的任务本身；输入框内容可能已被改成其它 ID（M7-P1 修复）。
    if (!task) return
    // 卡片所属项目必须仍是当前项目，覆盖不得跨项目发出（M7-R2 修复）。
    if (task.projectId !== active.id) return
    if (dirty) { toast.error('请先处理项目配置草稿，再更新任务覆盖。'); return }
    const projectId = active.id
    const revision = config.revision
    const binding = config.binding
    const seq = ++taskSeq.current
    setBusy(true)
    try {
      await taskApi.override(projectId, {
        revision, binding, id: task.id,
        change: { role, choice },
      })
      toast.success('任务覆盖已通过审核 CLI 更新。')
      const info = await taskApi.get(projectId, { revision, binding, id: task.id })
      if (seq !== taskSeq.current || projectIdRef.current !== projectId) return
      setTask({ ...info, projectId })
    } catch (e) {
      if (seq === taskSeq.current) toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      if (seq === taskSeq.current) setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="py-4"><CardTitle className="text-base">查找现有任务</CardTitle></CardHeader>
        <CardContent>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void query(taskId) }}>
            <Input value={taskId} onChange={(e) => setTaskId(e.target.value)}
              placeholder="32 位 Task ID" className="max-w-xs font-mono" />
            <Button type="submit" disabled={busy}>查询任务</Button>
          </form>
        </CardContent>
      </Card>

      {task && (
        <Card>
          <CardHeader className="flex-row items-center justify-between py-4">
            <div>
              <CardTitle className="font-mono text-sm">{task.id}</CardTitle>
              <p className="text-xs text-muted-foreground">来源为审核 CLI 的 status</p>
            </div>
            <Badge variant="secondary">风险 {task.risk || '未知'}</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            {Object.entries(task.stages).map(([role, stage]) => (
              <div key={role} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">{role === 'pre' ? 'PR 前审核' : 'PR 后正式审核'}</span>
                    {stage.status && <Badge variant={statusTone(stage.status)}>{zh(stage.status)}</Badge>}
                    {stage.failure && <Badge variant="destructive">{zh(stage.failure)}</Badge>}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    项目配置 {(role === 'pre' ? spec?.pre : spec?.formal) ? 'ON' : 'OFF'} · 生效 {stage.enabled ? 'ON' : 'OFF'} · 来源{' '}
                    {{ task: '任务覆盖', config: '项目配置', default: '引擎默认值' }[stage.source]} · 已使用 {stage.runs} 次
                  </div>
                </div>
                <Select value={stage.override} onValueChange={(v) => void override(role, v)} disabled={busy}>
                  <SelectTrigger className="w-28" aria-label={`${role} 任务覆盖`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {['inherit', 'on', 'off'].map((v) => (
                      <SelectItem key={v} value={v}>{v.toUpperCase()}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-2">
              <strong className="text-sm">审核阻塞</strong>
              {task.blockers.length
                ? task.blockers.map((value) => <Badge key={value} variant="destructive">{zh(value)}</Badge>)
                : <span className="text-xs text-muted-foreground">CLI 未报告审核阻塞</span>}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
