import { useState } from 'react'
import { Link, Outlet } from 'react-router-dom'
import { Menu, X } from 'lucide-react'
import { ADMIN_NAV, APP_NAME } from '@/config/app'
import { BrandMark, SidebarNav } from './Sidebar'
import { Button } from '@/components/ui'
import { cn } from '@/lib/cn'

export function AdminLayout() {
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <div className="min-h-screen bg-ink-50">
      <div className="flex min-h-screen">
        <aside
          className={cn(
            'fixed inset-y-0 left-0 z-40 w-64 border-r border-ink-800 bg-ink-950 text-white transition-transform lg:static lg:translate-x-0',
            mobileOpen ? 'translate-x-0' : '-translate-x-full',
          )}
        >
          <div className="flex h-14 items-center justify-between border-b border-white/10 px-4">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-brand-600 text-xs font-bold">
                SA
              </div>
              <div>
                <div className="text-sm font-semibold">{APP_NAME} Admin</div>
                <div className="text-[11px] text-white/60">Super Admin</div>
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="text-white hover:bg-white/10 lg:hidden"
              onClick={() => setMobileOpen(false)}
              aria-label="Close admin navigation"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          <div className="admin-nav">
            <SidebarNav items={ADMIN_NAV} onNavigate={() => setMobileOpen(false)} />
          </div>
          <div className="absolute bottom-0 left-0 right-0 border-t border-white/10 p-3">
            <Link
              to="/app/dashboard"
              className="block rounded-lg px-3 py-2 text-sm text-white/80 hover:bg-white/10"
            >
              ← Back to app
            </Link>
          </div>
        </aside>

        {mobileOpen ? (
          <button
            type="button"
            className="fixed inset-0 z-30 bg-ink-950/40 lg:hidden"
            aria-label="Close navigation overlay"
            onClick={() => setMobileOpen(false)}
          />
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-ink-200 bg-white px-4">
            <Button
              variant="ghost"
              size="sm"
              className="lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open admin navigation"
            >
              <Menu className="h-5 w-5" />
            </Button>
            <BrandMark compact />
            <div className="ml-auto text-sm text-ink-500">System control plane</div>
          </header>
          <main className="flex-1 px-4 py-6 lg:px-8">
            <Outlet />
          </main>
        </div>
      </div>
      <style>{`
        .admin-nav a { color: rgb(226 232 240); }
        .admin-nav a:hover { background: rgb(255 255 255 / 0.08); color: white; }
        .admin-nav a[aria-current="page"] { background: rgb(13 148 136 / 0.25); color: white; }
      `}</style>
    </div>
  )
}
