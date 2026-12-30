import { Badge } from '@/components/ui/badge'
import { compatibilityLabels, toolNames } from '@/hooks/use-config'
import type { ProjectDetail } from '@/lib/api'
import {
  GitPullRequestArrow, GitBranch, ShieldCheck, UserRoundCheck,
  BotMessageSquare, CheckCircle2, CircleSlash, Hammer, ListChecks,
} from 'lucide-react'
import { cn } from '@/lib/utils'

export function compatibilityBadge(value: string | undefined) {
  const info = compatibilityLabels[value ?? ''] ?? { label: value ?? '未知', tone: 'secondary' as const }
  return <Badge variant={info.tone}>{info.label}</Badge>
}

export function ProjectDetails({ entry }: { entry: ProjectDetail }) {
  return (
    <dl className="grid gap-3 text-sm sm:grid-cols-2">
      <div className="sm:col-span-2">
        <dt className="text-xs text-muted-foreground">工作树</dt>
        <dd className="break-all font-mono text-xs">{entry.root}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">分支</dt>
        <dd>{entry.branch || '不可用'}</dd>
      </div>
      <div>
        <dt className="text-xs text-muted-foreground">Git Remote</dt>
        <dd className="break-all">{entry.remote || '未配置'}</dd>
      </div>
      <div className="sm:col-span-2">
        <dt className="text-xs text-muted-foreground">审核 CLI</dt>
        <dd className="flex flex-wrap items-center gap-2">
          <code className="break-all font-mono text-xs">{entry.detectedEnginePath || '未检测到'}</code>
          {entry.engineVersion && <Badge variant="secondary">{entry.engineVersion}</Badge>}
        </dd>
      </div>
      <div className="sm:col-span-2">
        <dt className="text-xs text-muted-foreground">实际配置</dt>
        <dd className="flex flex-wrap items-center gap-2">
          <code className="break-all font-mono text-xs">{entry.actualConfig || '未绑定'}</code>
          {entry.actualConfig && (
            <Badge variant="outline">{entry.configMode === 'wrapper' ? '包装器默认路径' : '需显式传入 --config'}</Badge>
          )}
        </dd>
      </div>
      {entry.shared?.length > 0 && (
        <div className="sm:col-span-2">
          <dt className="text-xs text-muted-foreground">共享此文件的项目</dt>
          <dd>{entry.shared.map((s) => s.name).join('、')}</dd>
        </div>
      )}
    </dl>
  )
}

type Stage = {
  icon: React.ComponentType<{ className?: string }>
  title: string
  detail: string
  meta?: string
  enabled?: boolean
  review?: boolean
}

export function FlowPreview({ spec, example = false }: {
  spec: { pre: boolean; formal: boolean; preRuns: number; fixRounds: number; formalRounds: number; roles: Record<string, string[]> }
  example?: boolean
}) {
  const roleText = (role: string) =>
    spec.roles[role]?.map((tool) => toolNames[tool]).join(' → ') || '未配置候选工具'
  const stages: Stage[] = [
    { icon: Hammer, title: '开发与快速验证', detail: 'Developer 开发并执行本地快速验证' },
    {
      icon: BotMessageSquare, title: toolNames.pre, detail: roleText('pre'), review: true,
      enabled: spec.pre,
      meta: spec.pre ? `${spec.preRuns} 次审核 · ${spec.fixRounds} 轮修复` : undefined,
    },
    { icon: GitBranch, title: '全量验证与 Draft PR', detail: '本地全量验证 → Commit → Push → Draft PR' },
    {
      icon: ShieldCheck, title: toolNames.formal, detail: roleText('formal'), review: true,
      enabled: spec.formal,
      meta: spec.formal ? `软上限 ${spec.formalRounds} 轮` : undefined,
    },
    { icon: UserRoundCheck, title: '必要的 Verifier', detail: roleText('verifier') },
    { icon: ListChecks, title: 'CI 与 Quality Gate', detail: 'CI 可与独立审核并行执行' },
    { icon: GitPullRequestArrow, title: 'Owner 审批与合并', detail: '满足仓库现有门禁后进入审批与合并' },
  ]
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="font-semibold">流程预览</h2>
          <p className="text-xs text-muted-foreground">仅展示流程依赖和候选工具</p>
        </div>
        <Badge variant={example ? 'outline' : 'secondary'}>{example ? '默认示例' : '流程模拟'}</Badge>
      </div>
      <ol className="relative">
        {/* 连接线：贯穿整个时间轴 */}
        <span aria-hidden className="absolute top-3 bottom-3 left-[15px] w-px bg-border" />
        {stages.map((stage, i) => {
          const on = stage.enabled === true
          const off = stage.enabled === false
          const Icon = off ? CircleSlash : on ? CheckCircle2 : stage.icon
          return (
            <li key={i} className="relative flex gap-3 pb-5 last:pb-0">
              <span
                className={cn(
                  'z-10 flex size-8 shrink-0 items-center justify-center rounded-full border-2 bg-background',
                  on && 'border-primary bg-primary text-primary-foreground shadow-sm shadow-primary/30',
                  off && 'border-dashed border-muted-foreground/40 text-muted-foreground/60',
                  !on && !off && 'border-border text-muted-foreground',
                )}
              >
                <Icon className="size-4" />
              </span>
              <div className={cn('flex min-w-0 flex-1 items-start justify-between gap-2 pt-1', off && 'opacity-60')}>
                <div className="min-w-0">
                  <div className={cn('text-sm font-medium', off && 'line-through decoration-muted-foreground/40')}>
                    {stage.title}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">{stage.detail}</div>
                  {stage.meta && (
                    <div className="mt-1 inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                      {stage.meta}
                    </div>
                  )}
                </div>
                {stage.review && (
                  <Badge variant={on ? 'default' : 'outline'} className="shrink-0">
                    {on ? '执行' : '跳过'}
                  </Badge>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
