import { Badge } from '@/components/ui/badge'
import { compatibilityLabels, toolNames } from '@/hooks/use-config'
import type { ProjectDetail } from '@/lib/api'
import {
  ArrowDown,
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
  title: string
  detail: string
  meta?: string
  enabled?: boolean
  review?: boolean
  final?: boolean
}

export function FlowPreview({ spec, example = false }: {
  spec: { pre: boolean; formal: boolean; preRuns: number; fixRounds: number; formalRounds: number; roles: Record<string, string[]> }
  example?: boolean
}) {
  const roleText = (role: string) =>
    spec.roles[role]?.map((tool) => toolNames[tool]).join(' → ') || '未配置候选工具'
  const stages: Stage[] = [
    { title: 'Developer 开发', detail: '开发并执行本地快速验证' },
    {
      title: toolNames.pre, detail: roleText('pre'), review: true,
      enabled: spec.pre,
      meta: spec.pre ? `${spec.preRuns} 次审核 · ${spec.fixRounds} 轮修复` : undefined,
    },
    { title: '本地全量验证', detail: '按风险等级执行仓库现有验证' },
    { title: 'Commit → Push → Draft PR', detail: '推送并创建 Draft PR' },
    {
      title: toolNames.formal, detail: roleText('formal'), review: true,
      enabled: spec.formal,
      meta: spec.formal ? `软上限 ${spec.formalRounds} 轮` : undefined,
    },
    { title: '必要的 Verifier', detail: '按风险及缺陷执行独立核实' },
    { title: 'CI → Quality Gate', detail: 'CI 可与独立审核并行执行' },
    { title: 'Owner 人工审批', detail: '须满足调整后的审核豁免规则，才能合并。', final: true },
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
      <div className="rounded-xl bg-zinc-950 px-6 py-8 text-zinc-100 shadow-inner">
        <ol className="mx-auto max-w-md">
          {stages.map((stage, i) => {
            const off = stage.enabled === false
            return (
              <li key={i}>
                {i > 0 && (
                  <div aria-hidden className="flex justify-center py-2.5 text-zinc-600">
                    <ArrowDown className={cn('size-4', off && 'opacity-50')} />
                  </div>
                )}
                <div className={cn('text-center', off && 'opacity-40')}>
                  <div
                    className={cn(
                      'text-[15px] font-medium',
                      off ? 'text-zinc-500 line-through decoration-zinc-600' : 'text-zinc-50',
                      stage.final && 'text-base font-semibold',
                    )}
                  >
                    {off ? `跳过 ${stage.title}` : stage.title}
                  </div>
                  <div className={cn('mt-1 text-xs', off ? 'text-zinc-600' : 'text-zinc-400')}>
                    {stage.detail}
                  </div>
                  {stage.meta && !off && (
                    <div className="mt-1.5 inline-flex items-center rounded-md bg-zinc-800/80 px-2 py-0.5 text-[11px] text-zinc-400">
                      {stage.meta}
                    </div>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}
