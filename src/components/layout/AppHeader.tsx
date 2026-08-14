import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bell, LogOut, Menu, Search, Settings, User } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { Button } from '@/components/ui'
import { BusinessSwitcher } from './BusinessSwitcher'
import { seedData } from '@/data/seed'

export function AppHeader({ onMenuClick }: { onMenuClick?: () => void }) {
  const { session, logout } = useAuth()
  const navigate = useNavigate()
  const [userOpen, setUserOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  const unread = useMemo(
    () =>
      seedData.notifications.filter(
        (n) => n.userId === session?.user.id && !n.readAt,
      ).length,
    [session?.user.id],
  )

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setUserOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  return (
    <header className="sticky top-0 z-30 border-b border-ink-200/80 bg-white/90 backdrop-blur">
      <div className="flex h-16 items-center gap-3 px-4 lg:px-6">
        <Button
          variant="ghost"
          size="sm"
          className="lg:hidden"
          onClick={onMenuClick}
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </Button>

        <BusinessSwitcher />

        <div className="ml-auto hidden min-w-0 flex-1 items-center md:flex md:max-w-md">
          <label className="relative w-full">
            <span className="sr-only">Global search</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              type="search"
              placeholder="Search leads, campaigns…"
              className="h-9 w-full rounded-lg border border-ink-200 bg-ink-50 pl-9 pr-3 text-sm outline-none focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-500/20"
            />
          </label>
        </div>

        <Link
          to="/app/notifications"
          className="relative rounded-lg p-2 text-ink-600 hover:bg-ink-100"
          aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
        >
          <Bell className="h-5 w-5" />
          {unread > 0 ? (
            <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-brand-600" />
          ) : null}
        </Link>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-ink-100"
            onClick={() => setUserOpen((v) => !v)}
            aria-expanded={userOpen}
            aria-haspopup="menu"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-900 text-xs font-semibold text-white">
              {session?.user.fullName
                .split(' ')
                .map((p) => p[0])
                .slice(0, 2)
                .join('')
                .toUpperCase()}
            </span>
            <span className="hidden text-left text-sm lg:block">
              <span className="block font-medium text-ink-900">{session?.user.fullName}</span>
              <span className="block text-xs text-ink-500">{session?.membership.role}</span>
            </span>
          </button>
          {userOpen ? (
            <div
              className="absolute right-0 top-full z-40 mt-2 w-56 rounded-xl border border-ink-200 bg-white p-1 shadow-[var(--shadow-elevated)]"
              role="menu"
            >
              <MenuLink
                to="/app/settings/profile"
                icon={<User className="h-4 w-4" />}
                label="Profile"
                onClick={() => setUserOpen(false)}
              />
              <MenuLink
                to="/app/settings"
                icon={<Settings className="h-4 w-4" />}
                label="Settings"
                onClick={() => setUserOpen(false)}
              />
              <MenuLink
                to="/app/subscription"
                icon={<CreditCardIcon />}
                label="Subscription"
                onClick={() => setUserOpen(false)}
              />
              <button
                type="button"
                role="menuitem"
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-danger-500 hover:bg-red-50"
                onClick={() => {
                  void logout().then(() => navigate('/login'))
                }}
              >
                <LogOut className="h-4 w-4" />
                Logout
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  )
}

function MenuLink({
  to,
  icon,
  label,
  onClick,
}: {
  to: string
  icon: ReactNode
  label: string
  onClick?: () => void
}) {
  return (
    <Link
      to={to}
      role="menuitem"
      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink-700 hover:bg-ink-50"
      onClick={onClick}
    >
      {icon}
      {label}
    </Link>
  )
}

function CreditCardIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
    </svg>
  )
}
