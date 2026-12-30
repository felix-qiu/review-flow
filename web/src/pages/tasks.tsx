import { useState } from 'react'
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
  const [task, setTask] = useState<TaskInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const spec = config?.formSettings ?? config?.settings

  const query = async (id: string) => {
    if (!active || !config) {
      toast.error('当前项目配置不可用，请先在「项目管理」完成配置绑定。')
      return
    }
    if (!/^[a-f0-9]{32}$/.test(id)) { toast.error('请输入 32 位 Task ID。'); return }
    setBusy(true)
    try {
      setTask(await taskApi.get(active.id, { revision: config.revision, binding: config.binding, id }))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const override = async (role: string, choice: string) => {
    if (!active || !config) {
      toast.error('当前项目配置不可用，请先在「项目管理」完成配置绑定。')
      return
    }
    // 覆盖必须作用于已查询出的任务本身；输入框内容可能已被改成其它 ID（M7-P1 修复）。
    if (!task) return
    if (dirty) { toast.error('请先处理项目配置草稿，再更新任务覆盖。'); return }
    setBusy(true)
    try {
      await taskApi.override(active.id, {
        revision: config.revision, binding: config.binding, id: task.id,
        change: { role, choice },
      })
      toast.success('任务覆盖已通过审核 CLI 更新。')
      await query(task.id)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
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
