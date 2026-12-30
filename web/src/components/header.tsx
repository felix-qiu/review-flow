import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import { Separator } from '@/components/ui/separator'
import { SidebarTrigger } from '@/components/ui/sidebar'

type HeaderProps = React.HTMLAttributes<HTMLElement> & {
  fixed?: boolean
}

/** Fixed page header with scroll shadow + backdrop blur, modelled after shadcn-admin's header. */
export function Header({ className, fixed, children, ...props }: HeaderProps) {
  const [offset, setOffset] = useState(0)

  useEffect(() => {
    const onScroll = () => {
      setOffset(document.body.scrollTop || document.documentElement.scrollTop)
    }
    document.addEventListener('scroll', onScroll, { passive: true })
    return () => document.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header
      className={cn(
        'flex h-16 shrink-0 items-center gap-2 p-4',
        fixed && 'header-fixed peer/header sticky top-0 z-50 w-[inherit]',
        offset > 10 && fixed ? 'shadow-sm shadow-black/5' : 'shadow-none',
        className,
      )}
      {...props}
    >
      <div
        className={cn(
          'relative flex h-full w-full items-center gap-3',
          offset > 10 && fixed &&
            'after:absolute after:inset-0 after:-z-10 after:bg-background/80 after:backdrop-blur-md',
        )}
      >
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="h-5" />
        {children}
      </div>
    </header>
  )
}
