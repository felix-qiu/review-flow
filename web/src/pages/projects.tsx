import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { projectsApi, type ProjectDetail } from '@/lib/api'
import { useConfig } from '@/hooks/use-config'
import { ProjectDetails, compatibilityBadge } from '@/components/project-bits'

type FormState = { id?: string; name: string; root: string; configPath: string; enginePath: string; statePath: string }

const emptyForm: FormState = { name: '', root: '', configPath: '', enginePath: '', statePath: '' }

export function ProjectsPage() {
  const { projects, refreshProjects, selectProject } = useConfig()
  const [form, setForm] = useState<FormState | null>(null)
  const [removing, setRemoving] = useState<ProjectDetail | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const openEdit = (entry?: ProjectDetail) => {
    setError('')
    setForm(entry ? {
      id: entry.id, name: entry.name, root: entry.root,
      configPath: entry.configPath ?? '', enginePath: entry.enginePath ?? '', statePath: entry.statePath ?? '',
    } : { ...emptyForm })
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form) return
    setBusy(true)
    setError('')
    try {
      const saved = form.id
        ? await projectsApi.update(form.id, form as unknown as Record<string, string>)
        : await projectsApi.create(form as unknown as Record<string, string>)
      setForm(null)
      await refreshProjects()
      selectProject(saved.id)
      toast.success('项目关联已保存。')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!removing) return
    setBusy(true)
    try {
      await projectsApi.remove(removing.id)
      setRemoving(null)
      await refreshProjects()
      toast.success('项目关联已移除。')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={() => openEdit()}><Plus /> 添加项目</Button>
      </div>
      {projects.length ? projects.map((entry) => (
        <Card key={entry.id}>
          <CardHeader className="flex-row items-center justify-between py-4">
            <div className="flex items-center gap-2">
              <CardTitle className="text-base">{entry.name}</CardTitle>
              {compatibilityBadge(entry.compatibility)}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => openEdit(entry)}><Pencil /> 编辑</Button>
              <Button variant="destructive" size="sm" onClick={() => setRemoving(entry)}><Trash2 /> 移除</Button>
            </div>
          </CardHeader>
          <CardContent><ProjectDetails entry={entry} /></CardContent>
        </Card>
      )) : (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <h2 className="font-semibold">关联第一个 Git 项目</h2>
          <p className="text-sm text-muted-foreground">填写仓库的本地绝对路径，即可检查分支、审核工具和配置绑定。</p>
          <Button onClick={() => openEdit()}><Plus /> 添加项目</Button>
        </Card>
      )}

      <Dialog open={Boolean(form)} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent className="max-w-lg">
          {form && (
            <form onSubmit={submit} className="space-y-4">
              <DialogHeader>
                <DialogTitle>{form.id ? '编辑项目' : '添加项目'}</DialogTitle>
              </DialogHeader>
              <div className="grid gap-3">
                <div className="space-y-1.5">
                  <Label>项目名称</Label>
                  <Input required maxLength={120} value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label>Git 仓库绝对路径</Label>
                  <Input required placeholder="/path/to/repository" value={form.root}
                    onChange={(e) => setForm({ ...form, root: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label>审核配置的绝对路径</Label>
                  <Input placeholder="留空时检查已验证包装器的默认配置" value={form.configPath}
                    onChange={(e) => setForm({ ...form, configPath: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label>审核引擎的绝对路径</Label>
                  <Input placeholder="留空时检查仓库 tools/pr-ai-review/scripts/review.py" value={form.enginePath}
                    onChange={(e) => setForm({ ...form, enginePath: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label>任务状态目录</Label>
                  <Input placeholder="默认使用 ~/.local/state/usremote-review" value={form.statePath}
                    onChange={(e) => setForm({ ...form, statePath: e.target.value })} />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                填写配置路径时，外部 CLI 也须用 <code>--config</code> 指向此文件。
              </p>
              {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setForm(null)}>取消</Button>
                <Button type="submit" disabled={busy}>保存项目</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(removing)} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>移除项目关联</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            从 ReviewFlow 移除「{removing?.name}」。此操作只删除项目关联。
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoving(null)}>取消</Button>
            <Button variant="destructive" onClick={() => void remove()} disabled={busy}>移除关联</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
