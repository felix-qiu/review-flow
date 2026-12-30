import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { configApi } from '@/lib/api'
import { formatTime } from '@/lib/labels'
import { useConfig } from '@/hooks/use-config'

export function ConfigPage() {
  const { active, config, draft, setDraft, dirty, reload, protect, generation } = useConfig()
  // 预览事务快照：绑定完整上下文 {项目, revision, binding, 草稿, generation}，
  // 确认保存前逐一校验；任一变化（切项目/重载/外部修改）都拒绝过期保存（M7-R2 修复）。
  const [diff, setDiff] = useState<{
    title: string; patch: string; projectId: string; revision: number
    binding: string; generation: number; text?: string; backup?: string
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const textarea = useRef<HTMLTextAreaElement>(null)

  if (!active || !config) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-muted-foreground">
          当前项目配置不可用，请先完成项目绑定。
        </CardContent>
      </Card>
    )
  }

  const shared = (active.shared ?? []).map((s: { name: string }) => s.name).join('、')

  const showDiff = async (backupId?: string) => {
    setBusy(true)
    try {
      const body = { revision: config.revision, binding: config.binding, ...(backupId ? { backup: backupId } : { text: draft }) }
      const result = await configApi.diff(active.id, body)
      if (!result.patch) { toast.success('文件内容一致。'); return }
      setDiff({
        title: backupId ? '预览恢复' : '保存前检查差异',
        patch: result.patch,
        // 快照完整事务上下文：确认保存必须与用户看到的差异属于同一事务。
        projectId: active.id, revision: config.revision, binding: config.binding, generation,
        ...(backupId ? { backup: backupId } : { text: draft }),
      })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const confirm = async () => {
    if (!diff) return
    // 事务校验：预览后项目、配置 revision/binding 或加载世代任一变化 —— 拒绝过期保存。
    const stale = !active || !config
      || diff.projectId !== active.id
      || diff.revision !== config.revision
      || diff.binding !== config.binding
      || diff.generation !== generation
    if (stale) {
      setDiff(null)
      toast.error('预览后项目或配置已变化，本次保存已取消，请重新预览。')
      return
    }
    setBusy(true)
    try {
      if (diff.backup) {
        await configApi.restore(active.id, { revision: diff.revision, binding: diff.binding, backup: diff.backup })
      } else {
        await configApi.save(active.id, { revision: diff.revision, binding: diff.binding, text: diff.text ?? '' })
      }
      setDiff(null)
      // 事务化 reload：绑定本次保存事务的 {项目, generation, 草稿基线}；
      // 响应返回前用户已切换/重载/再编辑 —— 跳过，不得静默丢弃（M7-R3 及边界修复）。
      await reload(diff.projectId, { generation: diff.generation, expectDraft: draft })
      toast.success(diff.backup ? '已恢复配置，并备份恢复前的版本。' : '已写入实际配置文件，原版本已备份。')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      {shared && (
        <p className="rounded-lg border border-orange-500/40 bg-orange-500/10 px-4 py-2 text-sm">
          共享配置也用于 {shared}。
        </p>
      )}
      {config.warning && (
        <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2 text-sm text-destructive">
          {config.warning}
        </p>
      )}

      <Card>
        <CardHeader className="flex-row items-center justify-between py-4">
          <div>
            <CardTitle className="text-base">原始配置</CardTitle>
            <p className="font-mono text-xs text-muted-foreground">{active.actualConfig}</p>
          </div>
          <div className="flex items-center gap-2">
            {dirty && <Badge variant="secondary">未保存</Badge>}
            <Badge variant="outline">{config.jsonc ? 'JSONC' : 'JSON'}</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <textarea
            ref={textarea}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            aria-label="配置文件内容"
            className="h-96 w-full resize-y rounded-lg border bg-muted/30 p-3 font-mono text-xs leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => protect(() => { toast.success('已放弃修改，已重新加载本地配置。'); void reload() })} disabled={busy}>放弃修改</Button>
            <Button onClick={() => void showDiff()} disabled={busy || !dirty}>预览并保存</Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="py-4"><CardTitle className="text-base">备份与恢复</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {config.backups.length ? config.backups.map((item) => (
            <div key={item.id} className="flex items-center justify-between rounded-lg border p-2">
              <span className="text-sm">{formatTime(item.createdAt)}</span>
              <Button variant="outline" size="sm" onClick={() => void showDiff(item.id)} disabled={busy}>
                预览恢复
              </Button>
            </div>
          )) : (
            <p className="text-sm text-muted-foreground">首次写入前会自动保留原配置。</p>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(diff)} onOpenChange={(open) => !open && setDiff(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{diff?.title}</DialogTitle>
          </DialogHeader>
          <p className="break-all text-xs text-muted-foreground">
            {active.actualConfig}{shared ? `。同时影响共享项目 ${shared}` : ''}
          </p>
          <pre className="max-h-80 overflow-auto rounded-lg border bg-muted/30 p-3 font-mono text-xs leading-relaxed">
            {diff?.patch.split('\n').map((line, i) => (
              <div key={i} className={
                line.startsWith('+') ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' :
                line.startsWith('-') ? 'bg-red-500/10 text-red-700 dark:text-red-400' : ''
              }>{line}</div>
            ))}
          </pre>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDiff(null)}>取消</Button>
            <Button onClick={() => void confirm()} disabled={busy}>
              {diff?.backup ? '恢复备份' : '确认保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
