import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { AuthSession, BusinessProfile } from '@/types'
import { services } from '@/services'
import { seedData } from '@/data/seed'
import { LoadingState } from '@/components/ui'

interface AuthContextValue {
  session: AuthSession | null
  loading: boolean
  activeBusiness: BusinessProfile | null
  businesses: BusinessProfile[]
  setActiveBusinessId: (id: string) => void
  refreshSession: () => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

const BUSINESS_KEY = 'leadx.dev.activeBusiness'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null)
  const [loading, setLoading] = useState(true)
  const [activeBusinessId, setActiveBusinessIdState] = useState<string | null>(null)

  const refreshSession = useCallback(async () => {
    const next = await services.auth.getSession()
    setSession(next)
  }, [])

  useEffect(() => {
    void (async () => {
      try {
        await refreshSession()
        const stored = localStorage.getItem(BUSINESS_KEY)
        setActiveBusinessIdState(stored)
      } finally {
        setLoading(false)
      }
    })()
  }, [refreshSession])

  const businesses = useMemo(() => {
    if (!session) return []
    return seedData.businesses.filter(
      (b) => b.tenantId === session.tenant.id && b.status === 'active',
    )
  }, [session])

  useEffect(() => {
    if (!businesses.length) return
    if (activeBusinessId && businesses.some((b) => b.id === activeBusinessId)) return
    setActiveBusinessIdState(businesses[0]?.id ?? null)
  }, [businesses, activeBusinessId])

  const setActiveBusinessId = useCallback((id: string) => {
    setActiveBusinessIdState(id)
    localStorage.setItem(BUSINESS_KEY, id)
  }, [])

  const logout = useCallback(async () => {
    await services.auth.logout()
    setSession(null)
  }, [])

  const activeBusiness = businesses.find((b) => b.id === activeBusinessId) ?? null

  const value = useMemo(
    () => ({
      session,
      loading,
      activeBusiness,
      businesses,
      setActiveBusinessId,
      refreshSession,
      logout,
    }),
    [
      session,
      loading,
      activeBusiness,
      businesses,
      setActiveBusinessId,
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
