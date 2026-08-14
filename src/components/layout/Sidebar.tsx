import { NavLink } from 'react-router-dom'
import {
  Activity,
  BarChart3,
  Bell,
  Bookmark,
  Building,
  Building2,
  Coins,
  Contact,
  CreditCard,
  IndianRupee,
  Layers,
  LayoutDashboard,
  Radar,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Target,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { APP_NAME } from '@/config/app'
import { cn } from '@/lib/cn'

const ICONS: Record<string, LucideIcon> = {
  LayoutDashboard,
  Building2,
  Target,
  Users,
  Bookmark,
  BarChart3,
  UserPlus,
  CreditCard,
  Wallet,
  Bell,
  Settings,
  Shield,
  ShieldCheck,
  Building,
  Contact,
  Layers,
  Coins,
  IndianRupee,
  Activity,
  Radar,
  Sparkles,
}

export function SidebarNav({
  items,
  onNavigate,
}: {
  items: readonly { label: string; path: string; icon: string }[]
  onNavigate?: () => void
}) {
  return (
    <nav className="flex flex-col gap-1 p-3" aria-label="Primary">
      {items.map((item) => {
        const Icon = ICONS[item.icon] ?? LayoutDashboard
        return (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === '/admin'}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-brand-50 text-brand-800'
                  : 'text-ink-600 hover:bg-ink-100 hover:text-ink-900',
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden />
            {item.label}
          </NavLink>
        )
      })}
    </nav>
  )
}

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-700 text-sm font-bold text-white">
        LX
      </div>
      {!compact ? (
        <div>
          <div className="font-display text-base font-semibold text-ink-900">{APP_NAME}</div>
          <div className="text-[11px] text-ink-500">Lead Intelligence</div>
        </div>
      ) : null}
    </div>
  )
}
