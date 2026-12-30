import { Moon, Sun, LayoutGrid, FolderKanban, GitBranch, Users, Wrench, ListTodo, History, FileJson, Settings } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem,
} from '@/components/ui/sidebar'
import { Button } from '@/components/ui/button'

export const navMain = [
  { title: '概览', url: '/', icon: LayoutGrid },
  { title: '项目管理', url: '/projects', icon: FolderKanban },
  { title: '审核流程', url: '/workflow', icon: GitBranch },
  { title: '角色配置', url: '/roles', icon: Users },
  { title: '工具配置', url: '/tools', icon: Wrench },
  { title: '任务管理', url: '/tasks', icon: ListTodo },
  { title: '审核记录', url: '/history', icon: History },
]

export const navAdmin = [
  { title: '配置文件', url: '/config', icon: FileJson },
  { title: '系统设置', url: '/settings', icon: Settings },
]

export function AppSidebar({ theme, onToggleTheme }: { theme: string; onToggleTheme: () => void }) {
  const location = useLocation()
  const item = (entry: (typeof navMain)[number]) => (
    <SidebarMenuItem key={entry.url}>
      <SidebarMenuButton asChild isActive={location.pathname === entry.url}>
        <a href={`#${entry.url}`}>
          <entry.icon />
          <span>{entry.title}</span>
        </a>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
  return (
    <Sidebar>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <a href="#/">
                <img src="/mark.svg" alt="" className="size-6" />
                <span className="text-base font-semibold">ReviewFlow</span>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>工作台</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>{navMain.map(item)}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>管理</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>{navAdmin.map(item)}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <div className="flex items-center gap-2 px-2 py-1 text-muted-foreground">
          <span className="size-2 rounded-full bg-emerald-500" />
          <span className="text-xs">本地工作台</span>
          <Button variant="ghost" size="icon" className="ml-auto" onClick={onToggleTheme} aria-label="切换主题">
            {theme === 'dark' ? <Sun /> : <Moon />}
          </Button>
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}
