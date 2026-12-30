import { useEffect, useState } from 'react'
import { SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { Separator } from '@/components/ui/separator'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { AppSidebar } from '@/components/app-sidebar'
import { useProjects } from '@/hooks/use-projects'

export function ThemeToggleSync({ theme }: { theme: string }) {
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])
  return null
}

export function PageHeader({
  title, description, children,
}: { title: string; description?: string; children?: React.ReactNode }) {
  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b px-4">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-2 h-4" />
      <div className="min-w-0">
        <h1 className="truncate text-sm font-semibold">{title}</h1>
        {description && <p className="truncate text-xs text-muted-foreground">{description}</p>}
      </div>
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </header>
  )
}

export function Layout({ page, children }: { page: { title: string; description: string }; children: React.ReactNode }) {
  const { projects, projectId, select } = useProjects()
  const [theme, setTheme] = useState(() => localStorage.getItem('rf-theme') ?? 'light')
  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    localStorage.setItem('rf-theme', next)
  }
  return (
    <SidebarProvider>
      <ThemeToggleSync theme={theme} />
      <AppSidebar theme={theme} onToggleTheme={toggleTheme} />
      <main className="flex min-h-svh flex-1 flex-col">
        <PageHeader title={page.title} description={page.description}>
          <Select value={projectId} onValueChange={select}>
            <SelectTrigger className="w-56" aria-label="当前项目">
              <SelectValue placeholder="选择项目" />
            </SelectTrigger>
            <SelectContent>
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </PageHeader>
        <div className="flex-1 p-4 md:p-6">{children}</div>
      </main>
    </SidebarProvider>
  )
}
