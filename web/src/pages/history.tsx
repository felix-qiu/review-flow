import { useCallback, useEffect, useState } from 'react'
import { RefreshCw, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Separator } from '@/components/ui/separator'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { historyApi, type Finding, type TaskDetail, type TaskRow } from '@/lib/api'
import { formatTime, statusTone, zh } from '@/lib/labels'
import { PulseDot } from '@/components/pulse-dot'
import { useProjects } from '@/hooks/use-projects'

const severityFilters = ['P0', 'P1', 'P2', 'P3'] as const
const stateFilters = ['candidate', 'confirmed', 'false_positive', 'fixed', 'verified', 'unresolved'] as const

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === '') return null
  return (
    <div className="space-y-0.5">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-sm break-all">{value}</div>
    </div>
  )
}

function FindingCard({ finding }: { finding: Finding }) {
  return (
    <Card>
      <CardHeader className="py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="destructive">{zh(finding.severity)}</Badge>
          <Badge variant="secondary">{zh(finding.state)}</Badge>
          <span className="font-mono text-sm">
            {finding.path}:{finding.start}-{finding.end}
          </span>
          {finding.layer && <Badge variant="outline">{finding.layer}</Badge>}
          {finding.disputed && <Badge variant="destructive">有争议</Badge>}
          {finding.recheckRequired && <Badge variant="destructive">需复核</Badge>}
        </div>
      </CardHeader>
      <CardContent className="grid gap-3 pt-0 sm:grid-cols-2">
        <Field label="问题" value={finding.problem} />
        <Field label="证据" value={finding.evidence} />
        <Field label="触发条件" value={finding.trigger} />
        <Field label="影响" value={finding.impact} />
        <Field label="建议" value={finding.recommendation} />
        <Field label="处理说明" value={finding.resolution} />
        <Field label="验证者" value={finding.verifier} />
      </CardContent>
    </Card>
  )
}

function Detail({ detail }: { detail: TaskDetail }) {
  const [severity, setSeverity] = useState('all')
  const [state, setState] = useState('all')
  const findings = detail.reviews
    .flatMap((r) => r.findings)
    .filter((f) => (severity === 'all' || f.severity === severity) && (state === 'all' || f.state === state))
  return (
    <Tabs defaultValue="overview" className="gap-4">
      <TabsList>
        <TabsTrigger value="overview">任务概览</TabsTrigger>
        <TabsTrigger value="reviews">审核执行记录</TabsTrigger>
        <TabsTrigger value="findings">Finding{findings.length ? ` (${findings.length})` : ''}</TabsTrigger>
        <TabsTrigger value="events">事件与异常</TabsTrigger>
      </TabsList>

      <TabsContent value="overview" className="space-y-4">
        <Card>
          <CardHeader className="py-3">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="font-mono text-sm">{detail.id}</CardTitle>
              <Badge variant="secondary">风险 {detail.risk}</Badge>
              {detail.pr && <Badge variant="outline">PR {detail.pr}</Badge>}
              {detail.halt && <Badge variant="destructive">{zh(detail.halt)}</Badge>}
            </div>
          </CardHeader>
          <CardContent className="grid gap-3 pt-0 sm:grid-cols-2 lg:grid-cols-4">
            {Object.entries(detail.stages).map(([role, s]) => (
              <div key={role} className="space-y-1 rounded-lg border p-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{role === 'pre' ? '前置审核' : '正式审核'}</span>
                  <Badge variant={statusTone(s.status)}>{s.status ? zh(s.status) : '未执行'}</Badge>
                </div>
                <div className="text-xs text-muted-foreground">
                  {s.enabled ? '已启用' : '已停用'} · 来源 {s.source === 'task' ? '任务覆盖' : s.source === 'config' ? '项目配置' : '引擎默认值'} · 已用 {s.runs} 次
                </div>
                {s.failure && <Badge variant="destructive">{zh(s.failure)}</Badge>}
              </div>
            ))}
            <Field label="阻塞条件" value={detail.blockers.map(zh).join('、') || '无'} />
            <Field label="选择来源" value={detail.selection ? `${detail.selection.source} · ${detail.selection.mode}` : null} />
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="reviews" className="space-y-4">
        {detail.reviews.map((r) => (
          <Card key={r.id}>
            <CardHeader className="py-3">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-sm">{r.role === 'pre' ? '前置审核' : '正式审核'}</CardTitle>
                <Badge variant={statusTone(r.status)}>{r.status ? zh(r.status) : '未记录'}</Badge>
                {r.current_status && <Badge variant="outline">快照 {zh(r.current_status)}</Badge>}
                {r.last_failure && <Badge variant="destructive">{zh(r.last_failure)}</Badge>}
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 pt-0 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="分支" value={r.branch} />
              <Field label="风险" value={r.risk} />
              <Field label="审核重点" value={r.focus} />
              {r.attempt && Object.entries(r.attempt).map(([k, v]) => (
                <Field key={k} label={k} value={v} />
              ))}
              {(['head', 'base', 'previous'] as const).map((k) =>
                r[k] ? <Field key={k} label={k.toUpperCase()} value={<span className="font-mono">{r[k]!.slice(0, 12)}</span>} /> : null
              )}
            </CardContent>
          </Card>
        ))}
        {detail.reviews.length === 0 && <p className="text-sm text-muted-foreground">暂无审核执行记录。</p>}
      </TabsContent>

      <TabsContent value="findings" className="space-y-4">
        <div className="flex flex-wrap gap-3">
          <Select value={severity} onValueChange={setSeverity}>
            <SelectTrigger className="w-40"><SelectValue placeholder="严重级别" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">严重级别 · 全部</SelectItem>
              {severityFilters.map((s) => <SelectItem key={s} value={s}>{zh(s)}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={state} onValueChange={setState}>
            <SelectTrigger className="w-40"><SelectValue placeholder="状态" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">状态 · 全部</SelectItem>
              {stateFilters.map((s) => <SelectItem key={s} value={s}>{zh(s)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {findings.map((f) => <FindingCard key={f.id} finding={f} />)}
        {findings.length === 0 && <p className="text-sm text-muted-foreground">无匹配 Finding。</p>}
      </TabsContent>

      <TabsContent value="events">
        <Card>
          <CardContent className="pt-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-44">时间</TableHead>
                  <TableHead>事件</TableHead>
                  <TableHead>阶段</TableHead>
                  <TableHead>工具</TableHead>
                  <TableHead>异常</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {detail.events.map((e, i) => (
                  <TableRow key={i}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{formatTime(e.time)}</TableCell>
                    <TableCell>{e.action}</TableCell>
                    <TableCell>{e.role === 'pre' ? '前置' : e.role === 'formal' ? '正式' : '—'}</TableCell>
                    <TableCell>{e.tool ?? '—'}</TableCell>
                    <TableCell>{e.error ? <Badge variant="destructive">{zh(e.error)}</Badge> : '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  )
}

export function HistoryPage() {
  const { projects, projectId } = useProjects()
  const [tasks, setTasks] = useState<TaskRow[]>([])
  const [detail, setDetail] = useState<TaskDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const project = projects.find((p) => p.id === projectId)

  const refresh = useCallback(async () => {
    if (!projectId) return
    setLoading(true)
    try {
      setTasks(await historyApi.list(projectId))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [projectId])

  useEffect(() => {
    setDetail(null)
    void refresh()
  }, [refresh])

  const select = async (id: string) => {
    setLoading(true)
    try {
      setDetail(await historyApi.detail(projectId, id))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (/^[a-f0-9]{32}$/.test(query)) void select(query)
    else toast.error('请输入 32 位 Task ID。')
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-sm text-muted-foreground">按项目查看审核执行、Finding 和异常记录。</span>
        <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={loading}>
          <RefreshCw /> 重新加载
        </Button>
      </div>

      <Card>
        <CardHeader className="py-3"><CardTitle className="text-base">项目任务</CardTitle></CardHeader>
        <CardContent className="space-y-4 pt-0">
          <form onSubmit={submit} className="flex gap-2">
            <Input value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="32 位 Task ID" className="max-w-xs font-mono" />
            <Button type="submit" variant="secondary"><Search /> 查询</Button>
            <Button type="button" variant="outline" onClick={() => void refresh()} disabled={loading}>
              刷新
            </Button>
          </form>
          <Separator />
          {loading && !tasks.length ? (
            <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
          ) : tasks.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Task ID</TableHead>
                  <TableHead>PR</TableHead>
                  <TableHead>风险</TableHead>
                  <TableHead>审核次数</TableHead>
                  <TableHead>开放 Finding</TableHead>
                  <TableHead>更新时间</TableHead>
                  <TableHead className="text-right">状态</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tasks.map((row) => (
                  <TableRow key={row.id} className="cursor-pointer" onClick={() => void select(row.id)}>
                    <TableCell className="font-mono text-xs">{row.id}</TableCell>
                    <TableCell>{row.pr ?? '—'}</TableCell>
                    <TableCell>{row.risk}</TableCell>
                    <TableCell>{row.rounds} 次</TableCell>
                    <TableCell>{row.openFindings}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{formatTime(row.updatedAt)}</TableCell>
                    <TableCell className="text-right">
                      <Badge variant={statusTone(row.latestError ?? row.stages.formal?.status ?? row.stages.pre?.status)}>
                        {statusTone(row.latestError ?? row.stages.formal?.status ?? row.stages.pre?.status) === 'destructive' && (
                          <PulseDot className="bg-current" />
                        )}
                        {zh(row.latestError ?? row.stages.formal?.status ?? row.stages.pre?.status ?? '暂无审核')}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-sm text-muted-foreground">暂无可读取的任务。{project ? '' : '（请先在右上角选择项目）'}</p>
          )}
        </CardContent>
      </Card>

      {detail && <Detail detail={detail} />}
    </div>
  )
}
