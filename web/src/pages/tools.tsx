import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useConfig, toolNames } from '@/hooks/use-config'
import { toolsApi, type Detection } from '@/lib/api'

const toolFields: Record<string, { field: string; label: string; type?: string }[]> = {
  codex: [
    { field: 'path', label: 'CLI 路径' }, { field: 'provider', label: 'Provider' },
    { field: 'model', label: 'Model' }, { field: 'effort', label: 'Effort' },
    { field: 'timeout', label: '超时（秒）', type: 'number' },
  ],
  pi: [
    { field: 'path', label: 'CLI 路径' }, { field: 'provider', label: 'Provider' },
    { field: 'model', label: 'Model ID' }, { field: 'effort', label: 'Effort' },
    { field: 'timeout', label: '超时（秒）', type: 'number' },
  ],
  agv: [
    { field: 'provider', label: 'Provider' }, { field: 'model', label: 'Model' },
    { field: 'version', label: '宿主版本' },
  ],
}

export function ToolsPage() {
  const { config, active, edit, dirty } = useConfig()
  const [detection, setDetection] = useState<Detection[] | null>(null)
  const [detecting, setDetecting] = useState(false)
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

  const detect = async () => {
    if (!active) return
    setDetecting(true)
    try {
      setDetection(await toolsApi.detect(active.id))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setDetecting(false)
    }
  }

  const apply = async (tool: string, form: HTMLFormElement) => {
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>
    const current = (spec.tools[tool] ?? {}) as unknown as Record<string, string>
    const defaults: Record<string, string> = { timeout: '300', path: tool }
    const changes = Object.entries(data)
      .filter(([key, value]) => value !== String(current[key] ?? defaults[key] ?? ''))
      .map(([key, value]) => ({
        field: `tools.${tool}.${key}`,
        value: key === 'timeout' ? Number(value) : key === 'path' ? (value || tool) : (value || null),
      }))
    if (changes.length) {
      try {
        await edit(changes)
        toast.success('工具参数已应用。')
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e))
      }
    }
  }

  return (
    <div className="space-y-4">
  {dirty && (
    <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-700 dark:text-amber-400">
      当前表单基于未保存草稿，保存前请到「配置文件」预览差异。
    </p>
  )}
      <div className="flex items-center gap-3">
        <Button variant="outline" onClick={() => void detect()} disabled={detecting}>
          {detecting ? '检测中…' : '检测已保存的工具配置'}
        </Button>
        <span className="text-xs text-muted-foreground">使用本地路径与版本检查，模型连通性和隔离结论单独验证。</span>
      </div>

      {Object.entries(spec.tools).map(([tool, item]) => {
        const result = detection?.find((d) => d.name === tool)
        const fields = toolFields[tool] ?? []
        return (
          <Card key={tool}>
            <CardHeader className="flex-row items-center justify-between py-4">
              <div>
                <CardTitle className="text-base">{toolNames[tool]}</CardTitle>
                <p className="text-xs text-muted-foreground">
                  {tool === 'agv' ? '宿主交接，使用现有结果导入流程' : '复用本地 CLI 与既有认证'}
                </p>
              </div>
              <Switch
                checked={Boolean(item.enabled)}
                onCheckedChange={(v) => void edit([{ field: `tools.${tool}.enabled`, value: v }]).catch((e) =>
                  toast.error(e instanceof Error ? e.message : String(e)))}
                aria-label={`启用 ${toolNames[tool]}`}
              />
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
                onSubmit={(e) => { e.preventDefault(); void apply(tool, e.currentTarget) }}
              >
                {fields.map(({ field, label, type }) => (
                  <div key={field} className="space-y-1.5">
                    <Label>{label}</Label>
                    <Input name={field} type={type === 'number' ? 'number' : 'text'}
                      min={type === 'number' ? 1 : undefined} step={type === 'number' ? 1 : undefined}
                      defaultValue={(item as unknown as Record<string, string>)[field] ?? (field === 'timeout' ? 300 : field === 'path' ? tool : '')} />
                  </div>
                ))}
                <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                  <Label>隔离证据</Label>
                  <Input name="isolation_evidence" defaultValue={item.isolation_evidence ?? ''} />
                </div>
                <div><Button type="submit" variant="secondary">应用工具参数</Button></div>
              </form>
              {result && (
                <div className="space-y-1 rounded-lg border bg-muted/40 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">已保存配置的检测结果</span>
                    <Badge variant={result.complete ? 'secondary' : 'destructive'}>
                      {result.complete ? '前置字段齐备' : '前置条件待补充'}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {result.path || (tool === 'agv' ? '使用宿主交接' : 'CLI 不可用')}
                    {result.version ? ` · ${result.version}` : ' · 无 CLI 版本结果'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    隔离证据{result.evidenceExists === true ? '路径存在' : result.evidenceExists === false ? '路径不可用' : result.evidenceConfigured ? '已填写引用，待人工核实' : '未配置'}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}
