import { Badge } from '@/components/ui/badge'
import { compatibilityLabels, toolNames } from '@/hooks/use-config'
import type { ProjectDetail } from '@/lib/api'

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

export function FlowPreview({ spec, example = false }: {
  spec: { pre: boolean; formal: boolean; preRuns: number; fixRounds: number; formalRounds: number; roles: Record<string, string[]> }
  example?: boolean
}) {
  const roleText = (role: string) =>
    spec.roles[role]?.map((tool) => toolNames[tool]).join(' → ') || '未配置候选工具'
  const stages: { icon: string; title: string; detail: string; enabled?: boolean }[] = [
    { icon: 'code', title: '开发与快速验证', detail: 'Developer 开发并执行本地快速验证' },
    { icon: 'shield', title: toolNames.pre, detail: spec.pre ? `${roleText('pre')} · 最多 ${spec.preRuns} 次审核，${spec.fixRounds} 轮修复` : '按配置跳过本阶段', enabled: spec.pre },
    { icon: 'tasks', title: '全量验证与 Draft PR', detail: '本地全量验证 → Commit → Push → Draft PR' },
    { icon: 'shield', title: toolNames.formal, detail: spec.formal ? `${roleText('formal')} · 软上限 ${spec.formalRounds} 轮` : '按配置跳过本阶段', enabled: spec.formal },
    { icon: 'roles', title: '必要的 Verifier', detail: roleText('verifier') },
    { icon: 'flow', title: 'CI 与 Quality Gate', detail: 'CI 可与独立审核并行执行' },
    { icon: 'shield', title: 'Owner 审批与合并', detail: '满足仓库现有门禁后进入审批与合并' },
  ]
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="font-semibold">流程预览</h2>
          <p className="text-xs text-muted-foreground">仅展示流程依赖和候选工具</p>
        </div>
        <Badge variant={example ? 'outline' : 'secondary'}>{example ? '默认示例' : '流程模拟'}</Badge>
      </div>
      <ol className="space-y-3">
        {stages.map((stage, i) => (
          <li key={i} className="flex items-start gap-3">
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border text-muted-foreground data-[on=true]:border-primary data-[on=true]:bg-primary data-[on=true]:text-primary-foreground" data-on={stage.enabled === true}>
              {stage.enabled === true ? '✓' : i + 1}
            </span>
            <div className="flex-1">
              <div className="text-sm font-medium">{stage.title}</div>
              <div className="text-xs text-muted-foreground">{stage.detail}</div>
            </div>
            {stage.enabled !== undefined && (
              <Badge variant={stage.enabled ? 'secondary' : 'outline'}>
                {stage.enabled ? (stage.title === toolNames.pre && spec.preRuns === 0 ? '0 次可派发' : '执行') : '跳过'}
              </Badge>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}
