import { cn } from '@/lib/cn'

export function LoadingState({
  label = 'Loading…',
  className,
}: {
  label?: string
  className?: string
}) {
  return (
    <div
      className={cn('flex items-center justify-center gap-3 py-16 text-ink-600', className)}
      role="status"
      aria-live="polite"
    >
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-ink-200 border-t-brand-600" />
      <span className="text-sm font-medium">{label}</span>
    </div>
  )
}
