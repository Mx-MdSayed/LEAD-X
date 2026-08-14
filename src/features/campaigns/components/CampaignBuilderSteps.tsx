import { cn } from '@/lib/cn'

const STEPS = [
  'Business',
  'Requirement',
  'AI Analysis',
  'Targeting',
  'Settings',
  'Preview',
] as const

export function CampaignBuilderSteps({
  current,
  mode,
}: {
  current: number
  mode: 'ai' | 'manual'
}) {
  const labels =
    mode === 'manual'
      ? (['Business', 'Manual Targeting', 'Settings', 'Preview'] as const)
      : STEPS

  return (
    <ol className="mb-6 flex flex-wrap gap-2" aria-label="Campaign builder steps">
      {labels.map((label, index) => {
        const step = index + 1
        const active = step === current
        const done = step < current
        return (
          <li
            key={label}
            className={cn(
              'inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium',
              active && 'bg-brand-700 text-white',
              done && 'bg-brand-50 text-brand-800',
              !active && !done && 'bg-ink-100 text-ink-500',
            )}
          >
            <span
              className={cn(
                'flex h-5 w-5 items-center justify-center rounded-full text-[11px]',
                active ? 'bg-white/20' : 'bg-white/70 text-ink-700',
              )}
            >
              {step}
            </span>
            {label}
          </li>
        )
      })}
    </ol>
  )
}
