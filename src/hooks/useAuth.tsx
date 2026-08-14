import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { AuthSession, BusinessProfile, OnboardingState } from '@/types'
import { services } from '@/services'
import { LoadingState } from '@/components/ui'
import {
  getUiActiveBusinessId,
  setStoredToken,
  setUiActiveBusinessId,
} from '@/services/session/context'
import type { Permission, Role } from '@/config/permissions'
import { hasPermission, hasRole } from '@/lib/permissions'
import type { CreateBusinessInput } from '@/types'

interface AuthContextValue {
  session: AuthSession | null
  loading: boolean
  role: Role | null
  onboarding: OnboardingState | null
  activeBusiness: BusinessProfile | null
  activeBusinessId: string | null
  businesses: BusinessProfile[]
  allBusinesses: BusinessProfile[]
  switchBusiness: (id: string) => Promise<boolean>
  createBusiness: (input: CreateBusinessInput) => Promise<BusinessProfile>
  refreshBusinesses: () => Promise<void>
  refreshSession: () => Promise<AuthSession | null>
  logout: () => Promise<void>
  can: (permission: Permission) => boolean
  isRole: (role: Role) => boolean
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null)
  const [loading, setLoading] = useState(true)
  const [onboarding, setOnboarding] = useState<OnboardingState | null>(null)
  const [businesses, setBusinesses] = useState<BusinessProfile[]>([])
  const [allBusinesses, setAllBusinesses] = useState<BusinessProfile[]>([])
  const [activeBusinessId, setActiveBusinessIdState] = useState<string | null>(null)

  const refreshBusinesses = useCallback(async () => {
    if (!session) {
      setBusinesses([])
      setAllBusinesses([])
      return
    }
    try {
      const [active, all] = await Promise.all([
        services.businesses.listBusinesses({ includeArchived: false }),
        services.businesses.listBusinesses({ includeArchived: true }),
      ])
      setBusinesses(active)
      setAllBusinesses(all)
    } catch {
      setBusinesses([])
      setAllBusinesses([])
    }
  }, [session])

  const refreshSession = useCallback(async () => {
    const next = await services.auth.refreshSession()
    setSession(next)
    if (next) {
      setStoredToken(next.accessToken)
      try {
        const onb = await services.tenant.getOnboarding()
        setOnboarding(onb)
      } catch {
        setOnboarding(null)
      }
    } else {
      setOnboarding(null)
      setBusinesses([])
      setAllBusinesses([])
    }
    return next
  }, [])

  useEffect(() => {
    void (async () => {
      try {
        const next = await services.auth.getSession()
        setSession(next)
        if (next) {
          setStoredToken(next.accessToken)
          try {
            setOnboarding(await services.tenant.getOnboarding())
          } catch {
            setOnboarding(null)
          }
        }
        setActiveBusinessIdState(getUiActiveBusinessId())
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  useEffect(() => {
    if (!session) return
    void refreshBusinesses()
  }, [session, refreshBusinesses])

  useEffect(() => {
    if (!businesses.length) {
      if (activeBusinessId) {
        setActiveBusinessIdState(null)
        setUiActiveBusinessId(null)
      }
      return
    }
    if (activeBusinessId && businesses.some((b) => b.id === activeBusinessId)) return
    const fallback = businesses[0]?.id ?? null
    setActiveBusinessIdState(fallback)
    setUiActiveBusinessId(fallback)
  }, [businesses, activeBusinessId])

  const switchBusiness = useCallback(async (id: string) => {
    try {
      await services.businesses.setActiveBusiness(id)
      setActiveBusinessIdState(id)
      setUiActiveBusinessId(id)
      return true
    } catch {
      return false
    }
  }, [])

  const createBusiness = useCallback(
    async (input: CreateBusinessInput) => {
      const created = await services.businesses.createBusiness(input)
      await refreshBusinesses()
      await switchBusiness(created.id)
      return created
    },
    [refreshBusinesses, switchBusiness],
  )

  const logout = useCallback(async () => {
    await services.auth.logout()
    setSession(null)
    setOnboarding(null)
    setBusinesses([])
    setAllBusinesses([])
    setActiveBusinessIdState(null)
    setUiActiveBusinessId(null)
    setStoredToken(null)
  }, [])

  const role = session?.membership.role ?? null
  const activeBusiness = businesses.find((b) => b.id === activeBusinessId) ?? null

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      loading,
      role,
      onboarding,
      activeBusiness,
      activeBusinessId,
      businesses,
      allBusinesses,
      switchBusiness,
      createBusiness,
      refreshBusinesses,
      refreshSession,
      logout,
      can: (permission: Permission) => hasPermission(role, permission),
      isRole: (expected: Role) => hasRole(role, expected),
    }),
    [
      session,
      loading,
      role,
      onboarding,
      activeBusiness,
      activeBusinessId,
      businesses,
      allBusinesses,
      switchBusiness,
      createBusiness,
      refreshBusinesses,
      refreshSession,
      logout,
    ],
  )

  if (loading) {
    return <LoadingState label="Starting LeadX…" className="min-h-screen" />
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}

export function usePermission(permission: Permission): boolean {
  const { can } = useAuth()
  return can(permission)
}
