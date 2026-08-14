import { useEffect, useState } from 'react'
import { services } from '@/services'
import { cn } from '@/lib/cn'

export function SubscriptionBanner() {
  const [banner, setBanner] = useState<{
    tone: 'info' | 'success' | 'warning' | 'danger'
    message: string
  } | null>(null)

  useEffect(() => {
    void services.billing
      .getBannerState()
      .then(setBanner)
      .catch(() => setBanner(null))
  }, [])

  if (!banner) return null

  const toneClass =
    banner.tone === 'success'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
      : banner.tone === 'warning'
        ? 'border-amber-200 bg-amber-50 text-amber-950'
        : banner.tone === 'danger'
          ? 'border-rose-200 bg-rose-50 text-rose-950'
          : 'border-sky-200 bg-sky-50 text-sky-950'

  return (
    <div className={cn('mb-4 rounded-xl border px-4 py-2 text-sm', toneClass)} role="status">
      {banner.message}
    </div>
  )
}
