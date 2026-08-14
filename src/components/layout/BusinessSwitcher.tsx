import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Building2, Check, ChevronDown, Plus } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { cn } from '@/lib/cn'

export function BusinessSwitcher() {
  const { businesses, activeBusiness, switchBusiness, can } = useAuth()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [])

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        className="inline-flex max-w-[min(100vw-8rem,280px)] items-center gap-2 rounded-xl border border-ink-200 bg-white px-3 py-2 text-left shadow-sm transition hover:border-brand-300 hover:bg-brand-50/40"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label="Business switcher"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-700 text-white">
          <Building2 className="h-4 w-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-medium uppercase tracking-wide text-ink-500">
            Active business
          </span>
          <span className="block truncate text-sm font-semibold text-ink-900">
            {activeBusiness?.name ?? 'Select business'}
          </span>
        </span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-ink-400 transition', open && 'rotate-180')} />
      </button>

      {open ? (
        <div
          className="absolute left-0 top-full z-40 mt-2 w-[min(100vw-2rem,20rem)] rounded-xl border border-ink-200 bg-white p-1 shadow-[var(--shadow-elevated)]"
          role="listbox"
          aria-label="Businesses"
        >
          {businesses.length === 0 ? (
            <p className="px-3 py-3 text-sm text-ink-500">No active businesses yet.</p>
          ) : (
            businesses.map((biz) => {
              const selected = biz.id === activeBusiness?.id
              return (
                <button
                  key={biz.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm transition hover:bg-ink-50',
                    selected && 'bg-brand-50 text-brand-900',
                  )}
                  onClick={() => {
                    void switchBusiness(biz.id).then(() => setOpen(false))
                  }}
                >
                  <span
                    className={cn(
                      'h-2 w-2 shrink-0 rounded-full',
                      selected ? 'bg-brand-600' : 'bg-ink-300',
                    )}
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{biz.name}</span>
                    <span className="block truncate text-xs text-ink-500">{biz.industry}</span>
                  </span>
                  {selected ? <Check className="h-4 w-4 text-brand-700" aria-hidden /> : null}
                </button>
              )
            })
          )}
          <div className="my-1 border-t border-ink-100" />
          {can('business.create') ? (
            <Link
              to="/app/businesses/new"
              className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-brand-800 hover:bg-brand-50"
              onClick={() => setOpen(false)}
            >
              <Plus className="h-4 w-4" aria-hidden />
              Create Business
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
