import { useState } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { SidebarProvider } from '@/components/ui/sidebar'
import { Toaster } from '@/components/ui/sonner'
import { AppSidebar } from '@/components/app-sidebar'
import { Header } from '@/components/header'
import { CommandPalette } from '@/components/command-palette'
import { ConfigProvider, useConfig } from '@/hooks/use-config'
import { HistoryPage } from '@/pages/history'
import { OverviewPage } from '@/pages/overview'
import { ProjectsPage } from '@/pages/projects'
import { WorkflowPage } from '@/pages/workflow'
import { RolesPage } from '@/pages/roles'
import { ToolsPage } from '@/pages/tools'
import { TasksPage } from '@/pages/tasks'
import { ConfigPage } from '@/pages/config'
import { SettingsPage } from '@/pages/settings'

const pages: Record<string, { title: string; description: string }> = {
  '/': { title: '概览', description: '查看项目接入情况与审核流程。' },
  '/projects': { title: '项目管理', description: '关联本地 Git 仓库和审核 CLI 使用的配置文件。' },
  '/workflow': { title: '审核流程', description: '配置 PR 前独立审核和 PR 后正式审核。' },
  '/roles': { title: '角色配置', description: '为审核和验证角色配置有序的候选工具。' },
  '/tools': { title: '工具配置', description: '管理 Codex、Pi 和 Antigravity 的接入参数。' },
  '/tasks': { title: '任务管理', description: '查询已有任务并管理任务级审核覆盖。' },
  '/history': { title: '审核记录', description: '按项目查看审核执行、Finding 和异常记录。' },
  '/config': { title: '配置文件', description: '编辑真实 JSON / JSONC 文件，预览差异与恢复备份。' },
  '/settings': { title: '系统设置', description: '管理本地工作台的显示偏好。' },
}

function useTheme() {
  const [theme, setTheme] = useState(() => {
    const saved = localStorage.getItem('rf-theme')
      ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    document.documentElement.classList.toggle('dark', saved === 'dark')
    return saved
  })
  const toggleTheme = () => {
    document.documentElement.classList.add('theme-transition')
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.classList.toggle('dark', next === 'dark')
    setTheme(next)
    localStorage.setItem('rf-theme', next)
    window.setTimeout(() => document.documentElement.classList.remove('theme-transition'), 350)
  }
  return { theme, toggleTheme }
}

function Shell({ path, theme, onToggleTheme, children }: {
  path: string
  theme: string
  onToggleTheme: () => void
  children: React.ReactNode
}) {
  const { projects, projectId, selectProject, protect } = useConfig()
  return (
    <SidebarProvider>
      <AppSidebar
        theme={theme}
        onToggleTheme={onToggleTheme}
        projects={projects}
        projectId={projectId}
        onSelectProject={(id) => protect(() => selectProject(id))}
      />
      <main className="flex min-h-svh flex-1 flex-col">
        <Header fixed>
          <div>
            <h1 className="text-sm font-semibold">{pages[path].title}</h1>
            <p className="text-xs text-muted-foreground">{pages[path].description}</p>
          </div>
        </Header>
        <div className="flex-1 p-4 md:p-6">{children}</div>
      </main>
      <CommandPalette />
    </SidebarProvider>
  )
}

function AppRoutes({ theme, onToggleTheme }: { theme: string; onToggleTheme: () => void }) {
  const wrap = (path: string, node: React.ReactNode) => (
    <Shell path={path} theme={theme} onToggleTheme={onToggleTheme}>{node}</Shell>
  )
  return (
    <Routes>
      <Route path="/" element={wrap('/', <OverviewPage />)} />
      <Route path="/projects" element={wrap('/projects', <ProjectsPage />)} />
      <Route path="/workflow" element={wrap('/workflow', <WorkflowPage />)} />
      <Route path="/roles" element={wrap('/roles', <RolesPage />)} />
      <Route path="/tools" element={wrap('/tools', <ToolsPage />)} />
      <Route path="/tasks" element={wrap('/tasks', <TasksPage />)} />
      <Route path="/history" element={wrap('/history', <HistoryPage />)} />
      <Route path="/config" element={wrap('/config', <ConfigPage />)} />
      <Route path="/settings" element={wrap('/settings', <SettingsPage theme={theme} onToggleTheme={onToggleTheme} />)} />
    </Routes>
  )
}

export default function App() {
  const { theme, toggleTheme } = useTheme()
  return (
    <ConfigProvider>
      <HashRouter>
        <AppRoutes theme={theme} onToggleTheme={toggleTheme} />
        <Toaster position="top-center" richColors />
      </HashRouter>
    </ConfigProvider>
  )
}
