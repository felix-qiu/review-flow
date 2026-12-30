import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CommandDialog, CommandEmpty, CommandGroup, CommandInput,
  CommandItem, CommandList, CommandSeparator,
} from '@/components/ui/command'
import { navMain, navAdmin } from '@/components/app-sidebar'

/** ⌘K command palette for quick navigation and task lookup. */
export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((open) => !open)
      }
    }
    document.addEventListener('keydown', down)
    return () => document.removeEventListener('keydown', down)
  }, [])

  const go = (url: string) => {
    setOpen(false)
    navigate(url)
  }

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="搜索页面或输入 Task ID…" />
      <CommandList>
        <CommandEmpty>没有匹配的结果。</CommandEmpty>
        <CommandGroup heading="导航">
          {[...navMain, ...navAdmin].map((item) => (
            <CommandItem key={item.url} onSelect={() => go(item.url)}>
              <item.icon className="size-4" />
              <span>{item.title}</span>
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="审核记录">
          <CommandItem onSelect={() => go('/history')}>
            <span>打开审核记录页</span>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
