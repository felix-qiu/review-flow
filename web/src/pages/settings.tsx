import { Moon, Sun } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'

export function SettingsPage({ theme, onToggleTheme }: { theme: string; onToggleTheme: () => void }) {
  return (
    <Card className="max-w-lg">
      <CardHeader className="py-4"><CardTitle className="text-base">外观</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {theme === 'dark' ? <Moon className="size-4" /> : <Sun className="size-4" />}
            <Label htmlFor="theme-switch">深色主题</Label>
          </div>
          <Switch id="theme-switch" checked={theme === 'dark'} onCheckedChange={onToggleTheme} />
        </div>
        <Separator />
        <div className="flex items-center justify-between">
          <strong className="text-sm">界面语言</strong>
          <span className="text-sm text-muted-foreground">简体中文</span>
        </div>
      </CardContent>
    </Card>
  )
}
