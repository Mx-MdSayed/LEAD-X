import { useState } from 'react'
import { Outlet } from 'react-router-dom'
import { CUSTOMER_NAV } from '@/config/app'
import { BrandMark, SidebarNav } from './Sidebar'
import { AppHeader } from './AppHeader'
import { SubscriptionBanner } from '@/components/common/SubscriptionBanner'
import { cn } from '@/lib/cn'

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <div className="min-h-screen bg-[linear-gradient(180deg,#f8fafc_0%,#f1f5f9_100%)]">
      <div className="flex min-h-screen">
        <aside
          className={cn(
            'fixed inset-y-0 left-0 z-40 w-64 border-r border-ink-200 bg-white transition-transform lg:static lg:translate-x-0',
            mobileOpen ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          <div className="flex h-14 items-center border-b border-ink-100 px-4">
            <BrandMark />
          </div>
          <SidebarNav items={CUSTOMER_NAV} onNavigate={() => setMobileOpen(false)} />
        </aside>

        {mobileOpen ? (
          <button
            type="button"
            className="fixed inset-0 z-30 bg-ink-950/30 lg:hidden"
            aria-label="Close navigation overlay"
            onClick={() => setMobileOpen(false)}
          />
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col">
          <AppHeader onMenuClick={() => setMobileOpen(true)} />
          <main className="flex-1 px-4 py-6 lg:px-8">
            <SubscriptionBanner />
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  )
}
