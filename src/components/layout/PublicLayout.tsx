import { Link, Outlet } from 'react-router-dom'
import { APP_NAME, APP_TAGLINE } from '@/config/app'
import { Button } from '@/components/ui'
import { BrandMark } from './Sidebar'

export function PublicLayout() {
  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_#ecfdf8_0%,_#f8fafc_45%,_#f1f5f9_100%)]">
      <header className="border-b border-ink-200/70 bg-white/70 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Link to="/" aria-label={`${APP_NAME} home`}>
            <BrandMark />
          </Link>
          <nav className="flex items-center gap-2 sm:gap-3" aria-label="Public">
            <Link
              to="/pricing"
              className="hidden rounded-lg px-3 py-2 text-sm font-medium text-ink-700 hover:bg-ink-100 sm:inline-flex"
            >
              Pricing
            </Link>
            <Link to="/login">
              <Button variant="ghost" size="sm">
                Login
              </Button>
            </Link>
            <Link to="/register">
              <Button size="sm">Get started</Button>
            </Link>
          </nav>
        </div>
      </header>
      <main>
        <Outlet />
      </main>
      <footer className="border-t border-ink-200/70 bg-white/60">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-8 text-sm text-ink-500 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="font-semibold text-ink-800">{APP_NAME}</span> — {APP_TAGLINE}
          </div>
          <div>Discover · Verify · Qualify · Score · Manage · Export</div>
        </div>
      </footer>
    </div>
  )
}
