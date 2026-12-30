import { ArrowDown, ArrowUp, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { useConfig, toolNames } from '@/hooks/use-config'

const roleMeta: Record<string, { title: string; desc: string }> = {
  pre: { title: 'Pre Reviewer', desc: 'PR 前独立审核' },
  formal: { title: 'Formal Reviewer', desc: 'PR 后正式独立审核' },
  verifier: { title: 'Verifier', desc: '独立核实缺陷与修复' },
}

export function RolesPage() {
  const { config, edit, dirty } = useConfig()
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

  const mutate = async (role: string, list: string[]) => {
    try {
      await edit([{ field: `roles.${role}`, value: list }])
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    }
  }
  const move = async (role: string, index: number, direction: 'up' | 'down' | 'remove') => {
    const list = [...(spec.roles as Record<string, string[]>)[role]]
    if (direction === 'remove') list.splice(index, 1)
    else {
      const target = index + (direction === 'up' ? -1 : 1)
      ;[list[index], list[target]] = [list[target], list[index]]
    }
    await mutate(role, list)
  }

  return (
    <div className="space-y-4">
  {dirty && (
    <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-700 dark:text-amber-400">
      当前表单基于未保存草稿，保存前请到「配置文件」预览差异。
    </p>
  )}
      <Card>
        <CardHeader className="py-4"><CardTitle className="text-base">流程参与者</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between">
            <strong className="text-sm">Developer</strong>
            <span className="text-sm text-muted-foreground">开发、修复和本地验证</span>
          </div>
          <div className="flex items-center justify-between">
            <strong className="text-sm">Owner</strong>
            <span className="text-sm text-muted-foreground">人工决策和最终审批</span>
          </div>
        </CardContent>
      </Card>

      {(Object.entries(spec.roles) as [string, string[]][]).map(([role, list]) => (
        <Card key={role}>
          <CardHeader className="flex-row items-center justify-between py-4">
            <div>
              <CardTitle className="text-base">{roleMeta[role].title}</CardTitle>
              <p className="text-xs text-muted-foreground">{roleMeta[role].desc}</p>
            </div>
            <Select value="" onValueChange={(tool) => tool && void mutate(role, [...list, tool])} disabled={list.length >= 3}>
              <SelectTrigger className="w-40" aria-label="添加候选工具"><SelectValue placeholder="添加候选工具" /></SelectTrigger>
              <SelectContent>
                {(['codex', 'pi', 'agv'] as const).filter((tool) => !list.includes(tool)).map((tool) => (
                  <SelectItem key={tool} value={tool}>{toolNames[tool]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardHeader>
          <CardContent>
            <ol className="space-y-2">
              {list.map((tool, index) => (
                <li key={tool} className="flex items-center gap-3 rounded-lg border p-2">
                  <span className="text-sm text-muted-foreground">{index + 1}</span>
                  <div className="flex flex-1 flex-wrap items-center gap-2">
                    <strong className="text-sm">{toolNames[tool]}</strong>
                    <Badge variant={spec.tools[tool]?.enabled ? 'default' : 'outline'}>
                      {spec.tools[tool]?.enabled ? '已启用' : '已禁用'}
                    </Badge>
                    <Badge variant="outline">
                      {spec.tools[tool]?.provider && spec.tools[tool]?.isolation_evidence ? '已填写接入信息' : '待配置'}
                    </Badge>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" className="size-7" disabled={index === 0}
                      onClick={() => void move(role, index, 'up')} aria-label="上移"><ArrowUp className="size-3.5" /></Button>
                    <Button variant="ghost" size="icon" className="size-7" disabled={index === list.length - 1}
                      onClick={() => void move(role, index, 'down')} aria-label="下移"><ArrowDown className="size-3.5" /></Button>
                    <Button variant="ghost" size="icon" className="size-7 text-destructive"
                      onClick={() => void move(role, index, 'remove')} aria-label="移除"><X className="size-3.5" /></Button>
                  </div>
                </li>
              ))}
            </ol>
            {list.length === 0 && <p className="text-sm text-muted-foreground">当前没有候选工具。</p>}
          </CardContent>
        </Card>
      ))}

      <p className="rounded-lg border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
        审核派发仍遵循原有授权。候选顺序可作为选择参考。
      </p>
    </div>
  )
}
