import { useState } from 'react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { useConfig, toolNames } from '@/hooks/use-config'
import { FlowPreview } from '@/components/project-bits'

export function WorkflowPage() {
  const { config, draft, edit, dirty } = useConfig()
  const [risk, setRisk] = useState('R1')
  const spec = config?.formSettings ?? config?.settings

  if (!spec) {
    return (
      <Card>
        <CardContent className="py-8 text-center">
          <h2 className="font-semibold">配置表单待校验</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {config?.warning || '原始配置有待保存的修改。保存后可继续使用表单。'}
          </p>
        </CardContent>
      </Card>
    )
  }

  const toggle = async (field: 'pre' | 'formal', value: boolean) => {
    try {
      await edit([{ field, value }])
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    }
  }
  const limit = async (field: string, value: string) => {
    try {
      await edit([{ field, value: Number(value) }])
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
  {dirty && (
    <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-700 dark:text-amber-400">
      当前表单基于未保存草稿，保存前请到「配置文件」预览差异。
    </p>
  )}
      <div className="space-y-4">
        <Card>
          <CardHeader className="py-4"><CardTitle className="text-base">审核阶段</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium">{toolNames.pre}</div>
                <div className="text-xs text-muted-foreground">在开发者本地验证期间执行独立前审</div>
              </div>
              <Switch checked={spec.pre} onCheckedChange={(v) => void toggle('pre', v)} aria-label={toolNames.pre} />
            </div>
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium">{toolNames.formal}</div>
                <div className="text-xs text-muted-foreground">在 Draft PR 上执行正式独立审核</div>
              </div>
              <Switch checked={spec.formal} onCheckedChange={(v) => void toggle('formal', v)} aria-label={toolNames.formal} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="py-4"><CardTitle className="text-base">轮次限制</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="preRuns">独立前审次数</Label>
              <Select value={String(spec.preRuns)} onValueChange={(v) => void limit('preRuns', v)}>
                <SelectTrigger id="preRuns" className="w-20"><SelectValue /></SelectTrigger>
                <SelectContent>{Array.from({ length: 2 }, (_, n) => (
                  <SelectItem key={n} value={String(n)}>{n}</SelectItem>
                ))}</SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="fixRounds">前审修复轮次</Label>
              <Select value={String(spec.fixRounds)} onValueChange={(v) => void limit('fixRounds', v)}>
                <SelectTrigger id="fixRounds" className="w-20"><SelectValue /></SelectTrigger>
                <SelectContent>{Array.from({ length: 4 }, (_, n) => (
                  <SelectItem key={n} value={String(n)}>{n}</SelectItem>
                ))}</SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium">正式审核软上限</div>
                <div className="text-xs text-muted-foreground">继续下一轮需要 Owner 明确授权</div>
              </div>
              <Badge variant="secondary">{spec.formalRounds} 轮</Badge>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="py-4"><CardTitle className="text-base">风险与门禁</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="risk-choice">模拟风险等级</Label>
              <Select value={risk} onValueChange={setRisk}>
                <SelectTrigger id="risk-choice" className="w-24"><SelectValue /></SelectTrigger>
                <SelectContent>{['R0', 'R1', 'R2', 'R3'].map((r) => (
                  <SelectItem key={r} value={r}>{r}</SelectItem>
                ))}</SelectContent>
              </Select>
            </div>
            <p className="text-sm text-muted-foreground">
              {risk === 'R0'
                ? 'R0 的 CLI 全量入口只记录 Git 差异检查，其他 R0 验证按仓库规范手工执行。'
                : '执行仓库现有快速和全量验证。具体检查与改动范围及项目规范相关。'}
            </p>
            <p className="text-sm text-muted-foreground">
              {risk === 'R3'
                ? 'R3 需要独立 Verifier，争议项与未解决的高风险缺陷仍按原规则检查。'
                : '争议项与需要定向验证的缺陷按原规则交给独立 Verifier。'} 正式审核可能仍存在 REVIEW_REQUIRED。
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="pt-6">
          <FlowPreview spec={spec} />
        </CardContent>
      </Card>
      {dirty && <p className="text-xs text-muted-foreground lg:col-span-2">草稿有修改（{draft.length} 字符），请到「配置文件」页保存。</p>}
    </div>
  )
}
