import { ChevronsUpDown, FolderGit2, Plus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from '@/components/ui/sidebar'
import type { Project } from '@/lib/api'

type ProjectSwitcherProps = {
  projects: Project[]
  projectId: string
  onSelect: (id: string) => void
}

/** Project switcher in the sidebar header, modelled after shadcn-admin's team-switcher. */
export function ProjectSwitcher({ projects, projectId, onSelect }: ProjectSwitcherProps) {
  const { isMobile } = useSidebar()
  const navigate = useNavigate()
  const active = projects.find((p) => p.id === projectId)
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                <FolderGit2 className="size-4" />
              </div>
              <div className="grid flex-1 text-start text-sm leading-tight">
                <span className="truncate font-semibold">{active?.name ?? '选择项目'}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {active ? active.branch ?? active.remote ?? '本地项目' : '未选择'}
                </span>
              </div>
              <ChevronsUpDown className="ms-auto" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg"
            align="start"
            side={isMobile ? 'bottom' : 'right'}
            sideOffset={4}
          >
            <DropdownMenuLabel className="text-muted-foreground text-xs">
              项目
            </DropdownMenuLabel>
            {projects.map((p) => (
              <DropdownMenuItem key={p.id} onClick={() => onSelect(p.id)} className="gap-2">
                <FolderGit2 className="size-4 shrink-0" />
                <div className="grid flex-1 text-start leading-tight">
                  <span className="truncate font-medium">{p.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{p.branch ?? ''}</span>
                </div>
              </DropdownMenuItem>
            ))}
            {projects.length === 0 && (
              <DropdownMenuItem disabled>暂无项目</DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem className="gap-2" onClick={() => navigate('/projects')}>
              <Plus className="size-4" />
              <span>添加项目</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
