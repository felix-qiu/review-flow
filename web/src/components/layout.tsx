import { useEffect, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { SidebarProvider } from '@/components/ui/sidebar'
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { AppSidebar } from '@/components/app-sidebar'
import { Header } from '@/components/header'
import { PageTransition } from '@/components/page-transition'
import { CommandPalette } from '@/components/command-palette'
import { useProjects } from '@/hooks/use-projects'

export function ThemeToggleSync({ theme }: { theme: string }) {
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])
  return null
}

export function Layout({ page, children }: { page: { title: string; description: string }; children: React.ReactNode }) {
  const { projects, projectId, select } = useProjects()
  const [theme, setTheme] = useState(() => localStorage.getItem('rf-theme') ?? 'light')
  const toggleTheme = () => {
    document.documentElement.classList.add('theme-transition')
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    localStorage.setItem('rf-theme', next)
    window.setTimeout(() => document.documentElement.classList.remove('theme-transition'), 350)
  }
  return (
    <SidebarProvider>
      <ThemeToggleSync theme={theme} />
      <AppSidebar
        theme={theme}
        onToggleTheme={toggleTheme}
        projects={projects}
        projectId={projectId}
        onSelectProject={select}
      />
      <main className="flex min-h-svh flex-1 flex-col">
        <Header fixed>
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>工作台</BreadcrumbItem>
              <BreadcrumbSeparator><ChevronRight className="size-3.5" /></BreadcrumbSeparator>
              <BreadcrumbItem>
                <BreadcrumbPage>{page.title}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-xs text-muted-foreground md:inline">{page.description}</span>
          </div>
        </Header>
        <div className="flex-1 p-4 md:p-6">
          <PageTransition>
            <div className="mb-4">
              <h1 className="text-2xl font-semibold tracking-tight">{page.title}</h1>
              <p className="text-sm text-muted-foreground">{page.description}</p>
            </div>
            {children}
          </PageTransition>
        </div>
      </main>
      <CommandPalette />
    </SidebarProvider>
  )
}
