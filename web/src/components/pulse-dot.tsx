import { cn } from '@/lib/utils'

/** Small pulsing dot for attention-grabbing status badges. */
export function PulseDot({ className }: { className?: string }) {
  return (
    <span className="relative flex size-2">
      <span className={cn('absolute inline-flex h-full w-full animate-ping rounded-full opacity-60', className)} />
      <span className={cn('relative inline-flex size-2 rounded-full', className)} />
    </span>
  )
}
