import { useState, type KeyboardEvent } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/cn'

export function TagInput({
  label,
  values,
  onChange,
  placeholder = 'Add and press Enter',
  hint,
  disabled,
}: {
  label: string
  values: string[]
  onChange: (next: string[]) => void
  placeholder?: string
  hint?: string
  disabled?: boolean
}) {
  const [draft, setDraft] = useState('')

  const add = (raw: string) => {
    const value = raw.trim()
    if (!value) return
    if (values.some((v) => v.toLowerCase() === value.toLowerCase())) {
      setDraft('')
      return
    }
    onChange([...values, value])
    setDraft('')
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault()
      add(draft)
    } else if (event.key === 'Backspace' && !draft && values.length) {
      onChange(values.slice(0, -1))
    }
  }

  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium text-ink-700">{label}</label>
      <div
        className={cn(
          'flex min-h-11 flex-wrap items-center gap-2 rounded-lg border border-ink-200 bg-white px-2 py-1.5 shadow-sm',
          disabled && 'opacity-60',
        )}
      >
        {values.map((value) => (
          <span
            key={value}
            className="inline-flex items-center gap-1 rounded-md bg-brand-50 px-2 py-1 text-xs font-medium text-brand-900"
          >
            {value}
            {!disabled ? (
              <button
                type="button"
                className="rounded p-0.5 hover:bg-brand-100"
                aria-label={`Remove ${value}`}
                onClick={() => onChange(values.filter((v) => v !== value))}
              >
                <X className="h-3 w-3" />
              </button>
            ) : null}
          </span>
        ))}
        <input
          value={draft}
          disabled={disabled}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => add(draft)}
          placeholder={values.length ? '' : placeholder}
          className="min-w-[8rem] flex-1 border-0 bg-transparent px-1 py-1 text-sm outline-none"
          aria-label={label}
        />
      </div>
      {hint ? <p className="text-xs text-ink-500">{hint}</p> : null}
    </div>
  )
}
