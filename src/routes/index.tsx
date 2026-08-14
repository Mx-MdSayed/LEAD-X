import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { AppLayout } from '@/components/layout/AppLayout'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { RequireAuth, RequireSuperAdmin } from '@/routes/guards'
import { LoadingState } from '@/components/ui'

const LandingPage = lazy(() =>
  import('@/features/marketing/pages/LandingPage').then((m) => ({ default: m.LandingPage })),
)
const PricingPage = lazy(() =>
  import('@/features/marketing/pages/PricingPage').then((m) => ({ default: m.PricingPage })),
)
const LoginPage = lazy(() =>
  import('@/features/auth/pages/LoginPage').then((m) => ({ default: m.LoginPage })),
)
const RegisterPage = lazy(() =>
  import('@/features/auth/pages/RegisterPage').then((m) => ({ default: m.RegisterPage })),
)
const ForgotPasswordPage = lazy(() =>
  import('@/features/auth/pages/ForgotPasswordPage').then((m) => ({
    default: m.ForgotPasswordPage,
  })),
)
const DashboardPage = lazy(() =>
  import('@/features/dashboard/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
)
const BusinessesPage = lazy(() =>
  import('@/features/businesses/pages/BusinessesPage').then((m) => ({
    default: m.BusinessesPage,
  })),
)
const BusinessDetailPage = lazy(() =>
  import('@/features/businesses/pages/BusinessDetailPage').then((m) => ({
    default: m.BusinessDetailPage,
  })),
)
const CampaignsPage = lazy(() =>
  import('@/features/campaigns/pages/CampaignsPage').then((m) => ({ default: m.CampaignsPage })),
)
const CampaignCreatePage = lazy(() =>
  import('@/features/campaigns/pages/CampaignCreatePage').then((m) => ({
    default: m.CampaignCreatePage,
  })),
)
const CampaignDetailPage = lazy(() =>
  import('@/features/campaigns/pages/CampaignDetailPage').then((m) => ({
    default: m.CampaignDetailPage,
  })),
)
const LeadsPage = lazy(() =>
  import('@/features/leads/pages/LeadsPage').then((m) => ({ default: m.LeadsPage })),
)
const LeadDetailPage = lazy(() =>
  import('@/features/leads/pages/LeadDetailPage').then((m) => ({ default: m.LeadDetailPage })),
)
const SavedLeadsPage = lazy(() =>
  import('@/features/leads/pages/SavedLeadsPage').then((m) => ({ default: m.SavedLeadsPage })),
)
const AnalyticsPage = lazy(() =>
  import('@/features/analytics/pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })),
)
const TeamPage = lazy(() =>
  import('@/features/team/pages/TeamPage').then((m) => ({ default: m.TeamPage })),
)
const SubscriptionPage = lazy(() =>
  import('@/features/subscription/pages/SubscriptionPage').then((m) => ({
    default: m.SubscriptionPage,
  })),
)
const NotificationsPage = lazy(() =>
  import('@/features/notifications/pages/NotificationsPage').then((m) => ({
    default: m.NotificationsPage,
  })),
)
const SettingsPage = lazy(() =>
  import('@/features/settings/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)
const AdminOverviewPage = lazy(() =>
  import('@/features/admin/pages/AdminPages').then((m) => ({ default: m.AdminOverviewPage })),
)
const AdminUsersPage = lazy(() =>
  import('@/features/admin/pages/AdminPages').then((m) => ({ default: m.AdminUsersPage })),
)
const AdminTenantsPage = lazy(() =>
  import('@/features/admin/pages/AdminPages').then((m) => ({ default: m.AdminTenantsPage })),
)
const AdminBusinessesPage = lazy(() =>
  import('@/features/admin/pages/AdminPages').then((m) => ({ default: m.AdminBusinessesPage })),
)
const AdminCampaignsPage = lazy(() =>
  import('@/features/admin/pages/AdminPages').then((m) => ({ default: m.AdminCampaignsPage })),
)
const AdminLeadsPage = lazy(() =>
  import('@/features/admin/pages/AdminPages').then((m) => ({ default: m.AdminLeadsPage })),
)
const AdminPlansPage = lazy(() =>
  import('@/features/admin/pages/AdminPages').then((m) => ({ default: m.AdminPlansPage })),
)
const AdminCreditsPage = lazy(() =>
  import('@/features/admin/pages/AdminPages').then((m) => ({ default: m.AdminCreditsPage })),
)
const AdminSettingsPage = lazy(() =>
  import('@/features/admin/pages/AdminPages').then((m) => ({ default: m.AdminSettingsPage })),
)
const AdminActivityPage = lazy(() =>
  import('@/features/admin/pages/AdminPages').then((m) => ({ default: m.AdminActivityPage })),
)

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<LoadingState label="Loading page…" />}>{children}</Suspense>
}

export function AppRouter() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route
          path="/"
          element={
            <Lazy>
              <LandingPage />
            </Lazy>
          }
        />
        <Route
          path="/pricing"
          element={
            <Lazy>
              <PricingPage />
            </Lazy>
          }
        />
        <Route
          path="/login"
          element={
            <Lazy>
              <LoginPage />
            </Lazy>
          }
        />
        <Route
          path="/register"
          element={
            <Lazy>
              <RegisterPage />
            </Lazy>
          }
        />
        <Route
          path="/forgot-password"
          element={
            <Lazy>
              <ForgotPasswordPage />
            </Lazy>
          }
        />
      </Route>

      <Route element={<RequireAuth />}>
        <Route path="/app" element={<AppLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route
            path="dashboard"
            element={
              <Lazy>
                <DashboardPage />
              </Lazy>
            }
          />
          <Route
            path="businesses"
            element={
              <Lazy>
                <BusinessesPage />
              </Lazy>
            }
          />
          <Route
            path="businesses/:businessId"
            element={
              <Lazy>
                <BusinessDetailPage />
              </Lazy>
            }
          />
          <Route
            path="campaigns"
            element={
              <Lazy>
                <CampaignsPage />
              </Lazy>
            }
          />
          <Route
            path="campaigns/new"
            element={
              <Lazy>
                <CampaignCreatePage />
              </Lazy>
            }
          />
          <Route
            path="campaigns/:campaignId"
            element={
              <Lazy>
                <CampaignDetailPage />
              </Lazy>
            }
          />
          <Route
            path="leads"
            element={
              <Lazy>
                <LeadsPage />
              </Lazy>
            }
          />
          <Route
            path="leads/:leadId"
            element={
              <Lazy>
                <LeadDetailPage />
              </Lazy>
            }
          />
          <Route
            path="saved-leads"
            element={
              <Lazy>
                <SavedLeadsPage />
              </Lazy>
            }
          />
          <Route
            path="analytics"
            element={
              <Lazy>
                <AnalyticsPage />
              </Lazy>
            }
          />
          <Route
            path="team"
            element={
              <Lazy>
                <TeamPage />
              </Lazy>
            }
          />
          <Route
            path="subscription"
            element={
              <Lazy>
                <SubscriptionPage />
              </Lazy>
            }
          />
          <Route
            path="notifications"
            element={
              <Lazy>
                <NotificationsPage />
              </Lazy>
            }
          />
          <Route
            path="settings"
            element={
              <Lazy>
                <SettingsPage />
              </Lazy>
            }
          />
        </Route>
      </Route>

      <Route element={<RequireSuperAdmin />}>
        <Route path="/admin" element={<AdminLayout />}>
          <Route
            index
            element={
              <Lazy>
                <AdminOverviewPage />
              </Lazy>
            }
          />
          <Route
            path="users"
            element={
              <Lazy>
                <AdminUsersPage />
              </Lazy>
            }
          />
          <Route
            path="tenants"
            element={
              <Lazy>
                <AdminTenantsPage />
              </Lazy>
            }
          />
          <Route
            path="businesses"
            element={
              <Lazy>
                <AdminBusinessesPage />
              </Lazy>
            }
          />
          <Route
            path="campaigns"
            element={
              <Lazy>
                <AdminCampaignsPage />
              </Lazy>
            }
          />
          <Route
            path="leads"
            element={
              <Lazy>
                <AdminLeadsPage />
              </Lazy>
            }
          />
          <Route
            path="plans"
            element={
              <Lazy>
                <AdminPlansPage />
              </Lazy>
            }
          />
          <Route
            path="credits"
            element={
              <Lazy>
                <AdminCreditsPage />
              </Lazy>
            }
          />
          <Route
            path="settings"
            element={
              <Lazy>
                <AdminSettingsPage />
              </Lazy>
            }
          />
          <Route
            path="activity"
            element={
              <Lazy>
                <AdminActivityPage />
              </Lazy>
            }
          />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
