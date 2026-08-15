/**
 * Application-level constants and navigation config.
 */

export const APP_NAME = 'LeadX'
export const APP_TAGLINE = 'Find Better Leads. Grow Faster.'

export const CUSTOMER_NAV = [
  { label: 'Dashboard', path: '/app/dashboard', icon: 'LayoutDashboard' },
  { label: 'Businesses', path: '/app/businesses', icon: 'Building2' },
  { label: 'Campaigns', path: '/app/campaigns', icon: 'Target' },
  { label: 'Leads', path: '/app/leads', icon: 'Users' },
  { label: "Today's leads", path: '/app/leads/today', icon: 'Users' },
  { label: 'Automation', path: '/app/automation/history', icon: 'Activity' },
  { label: 'Verification', path: '/app/verification', icon: 'ShieldCheck' },
  { label: 'Saved Leads', path: '/app/saved-leads', icon: 'Bookmark' },
  { label: 'Analytics', path: '/app/analytics', icon: 'BarChart3' },
  { label: 'Team', path: '/app/team', icon: 'UserPlus' },
  { label: 'Subscription', path: '/app/subscription', icon: 'CreditCard' },
  { label: 'Billing', path: '/app/billing', icon: 'Wallet' },
  { label: 'Usage', path: '/app/billing/usage', icon: 'BarChart3' },
  { label: 'Notifications', path: '/app/notifications', icon: 'Bell' },
  { label: 'Settings', path: '/app/settings', icon: 'Settings' },
] as const

export const ADMIN_NAV = [
  { label: 'Overview', path: '/admin', icon: 'Shield' },
  { label: 'Users', path: '/admin/users', icon: 'Users' },
  { label: 'Tenants', path: '/admin/tenants', icon: 'Building' },
  { label: 'Businesses', path: '/admin/businesses', icon: 'Building2' },
  { label: 'Campaigns', path: '/admin/campaigns', icon: 'Target' },
  { label: 'Leads', path: '/admin/leads', icon: 'Contact' },
  { label: 'Plans', path: '/admin/plans', icon: 'Layers' },
  { label: 'Credits', path: '/admin/credits', icon: 'Coins' },
  { label: 'Platform billing', path: '/admin/billing', icon: 'IndianRupee' },
  { label: 'Revenue', path: '/admin/revenue', icon: 'IndianRupee' },
  { label: 'Customers', path: '/admin/customers', icon: 'Users' },
  { label: 'Discovery', path: '/admin/discovery', icon: 'Radar' },
  { label: 'AI', path: '/admin/ai', icon: 'Sparkles' },
  { label: 'Automation', path: '/admin/automation', icon: 'Activity' },
  { label: 'Security', path: '/admin/security', icon: 'ShieldCheck' },
  { label: 'Settings', path: '/admin/settings', icon: 'Settings' },
  { label: 'Activity', path: '/admin/activity', icon: 'Activity' },
] as const

export const PUBLIC_NAV = [
  { label: 'Pricing', path: '/pricing' },
  { label: 'Login', path: '/login' },
  { label: 'Register', path: '/register' },
] as const
