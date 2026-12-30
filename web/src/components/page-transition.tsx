import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { cn } from '@/lib/utils'

/** Fades + slides in content on route change. */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const location = useLocation()
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    setVisible(false)
    const id = requestAnimationFrame(() => setVisible(true))
    return () => cancelAnimationFrame(id)
  }, [location.pathname])
  return (
    <div className={cn('transition-all duration-300 ease-out', visible ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0')}>
      {children}
    </div>
  )
}
