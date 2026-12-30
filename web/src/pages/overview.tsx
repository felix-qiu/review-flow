import { Link } from 'react-router-dom'
import { FolderKanban, GitBranch, ShieldCheck, ArrowRight } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { CountUp } from '@/components/count-up'
import { useConfig } from '@/hooks/use-config'
import { ProjectDetails, compatibilityBadge, FlowPreview } from '@/components/project-bits'

const defaultSettings = {
  pre: false, formal: false, preRuns: 1, fixRounds: 3, formalRounds: 3,
  roles: { pre: [], formal: [], verifier: [] }, tools: {},
}

export function OverviewPage() {
  const { projects, active, config } = useConfig()
  const spec = config?.formSettings ?? config?.settings
  const stats = [
    { icon: FolderKanban, label: '已关联项目', value: projects.length, detail: active?.name || '添加 Git 仓库' },
    { icon: GitBranch, label: '已开启审核阶段', value: spec ? Number(spec.pre) + Number(spec.formal) : null, suffix: ' / 2', detail: spec ? '按当前项目配置预览' : '等待有效配置' },
  ]
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((s) => (
          <Card key={s.label}>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
                <s.icon className="size-4" /> {s.label}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-semibold">
                {s.value === null ? '—' : <><CountUp value={s.value} />{s.suffix}</>}
              </div>
              <p className="mt-1 truncate text-xs text-muted-foreground">{s.detail}</p>
            </CardContent>
          </Card>
        ))}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <ShieldCheck className="size-4" /> 配置接入
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-semibold">{active ? compatibilityBadge(active.compatibility) : '待关联'}</div>
            <p className="mt-1 truncate text-xs text-muted-foreground">{active?.engineVersion || '等待检测审核 CLI'}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          {active ? (
            <Card>
              <CardHeader className="flex-row items-center justify-between py-4">
                <CardTitle className="text-base">{active.name}</CardTitle>
                {compatibilityBadge(active.compatibility)}
              </CardHeader>
              <CardContent className="space-y-4">
                <ProjectDetails entry={active} />
                <div className="flex gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link to="/projects">管理项目 <ArrowRight /></Link>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <Link to="/workflow">编辑审核流程 <ArrowRight /></Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card className="flex flex-col items-center gap-3 py-10 text-center">
              <FolderKanban className="size-10 text-muted-foreground" />
              <div>
                <h2 className="font-semibold">关联第一个 Git 项目</h2>
                <p className="text-sm text-muted-foreground">填写仓库的本地绝对路径，即可检查分支、审核工具和配置绑定。</p>
              </div>
              <Button asChild><Link to="/projects">前往项目管理</Link></Button>
            </Card>
          )}
          <Card>
            <CardHeader className="flex-row items-center justify-between py-4">
              <CardTitle className="text-base">合并门禁</CardTitle>
              <ShieldCheck className="size-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                审核开关只控制审核是否执行。正式审核关闭时，现有 REVIEW_REQUIRED 仍可能阻塞合并。CI、Quality Gate 和 Owner 审批以原系统为准。
              </p>
            </CardContent>
          </Card>
        </div>
        <Card>
          <CardContent className="pt-6">
            <FlowPreview spec={spec ?? defaultSettings} example={!spec} />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
