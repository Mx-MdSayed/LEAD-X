import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { AppLayout } from '@/components/layout/AppLayout'
import { AdminLayout } from '@/components/layout/AdminLayout'
import {
  RequireAuth,
  RequireOnboardingComplete,
  RequirePermission,
  RequireSuperAdmin,
} from '@/routes/guards'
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
const ResetPasswordPage = lazy(() =>
  import('@/features/auth/pages/ResetPasswordPage').then((m) => ({
    default: m.ResetPasswordPage,
  })),
)
const UnauthorizedPage = lazy(() =>
  import('@/features/auth/pages/UnauthorizedPage').then((m) => ({
    default: m.UnauthorizedPage,
  })),
)
const OnboardingPage = lazy(() =>
  import('@/features/onboarding/pages/OnboardingPage').then((m) => ({
    default: m.OnboardingPage,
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
const BusinessCreatePage = lazy(() =>
  import('@/features/businesses/pages/BusinessCreatePage').then((m) => ({
    default: m.BusinessCreatePage,
  })),
)
const BusinessEditPage = lazy(() =>
  import('@/features/businesses/pages/BusinessEditPage').then((m) => ({
    default: m.BusinessEditPage,
  })),
)
const BusinessDetailPage = lazy(() =>
  import('@/features/businesses/pages/BusinessDetailPage').then((m) => ({
    default: m.BusinessDetailPage,
  })),
)
const BusinessSettingsPage = lazy(() =>
  import('@/features/businesses/pages/BusinessSettingsPage').then((m) => ({
    default: m.BusinessSettingsPage,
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
const CampaignEditPage = lazy(() =>
  import('@/features/campaigns/pages/CampaignEditPage').then((m) => ({
    default: m.CampaignEditPage,
  })),
)
const LeadsPage = lazy(() =>
  import('@/features/leads/pages/LeadsPage').then((m) => ({ default: m.LeadsPage })),
)
const TodaysLeadsPage = lazy(() =>
  import('@/features/leads/pages/TodaysLeadsPage').then((m) => ({ default: m.TodaysLeadsPage })),
)
const AutomationHistoryPage = lazy(() =>
  import('@/features/automation/pages/AutomationHistoryPage').then((m) => ({
    default: m.AutomationHistoryPage,
  })),
)
const CampaignAutomationPage = lazy(() =>
  import('@/features/campaigns/pages/CampaignAutomationPage').then((m) => ({
    default: m.CampaignAutomationPage,
  })),
)
const VerificationPage = lazy(() =>
  import('@/features/verification/pages/VerificationPage').then((m) => ({
    default: m.VerificationPage,
  })),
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
const AcceptInvitePage = lazy(() =>
  import('@/features/team/pages/AcceptInvitePage').then((m) => ({
    default: m.AcceptInvitePage,
  })),
)
const SubscriptionPage = lazy(() =>
  import('@/features/subscription/pages/SubscriptionPage').then((m) => ({
    default: m.SubscriptionPage,
  })),
)
const BillingPage = lazy(() =>
  import('@/features/subscription/pages/BillingPage').then((m) => ({
    default: m.BillingPage,
  })),
)
const BillingUsagePage = lazy(() =>
  import('@/features/subscription/pages/BillingUsagePage').then((m) => ({
    default: m.BillingUsagePage,
  })),
)
const CheckoutPage = lazy(() =>
  import('@/features/subscription/pages/CheckoutPage').then((m) => ({
    default: m.CheckoutPage,
  })),
)
const CheckoutResultPage = lazy(() =>
  import('@/features/subscription/pages/CheckoutPage').then((m) => ({
    default: m.CheckoutResultPage,
  })),
)
const OwnerBillingPage = lazy(() =>
  import('@/features/admin/pages/OwnerBillingPage').then((m) => ({
    default: m.OwnerBillingPage,
  })),
)
const OwnerRevenuePage = lazy(() =>
  import('@/features/admin/pages/OwnerRevenuePage').then((m) => ({
    default: m.OwnerRevenuePage,
  })),
)
const OwnerCustomersPage = lazy(() =>
  import('@/features/admin/pages/OwnerCustomersPage').then((m) => ({
    default: m.OwnerCustomersPage,
  })),
)
const OwnerDiscoveryPage = lazy(() =>
  import('@/features/admin/pages/OwnerDiscoveryPage').then((m) => ({
    default: m.OwnerDiscoveryPage,
  })),
)
const OwnerAiPage = lazy(() =>
  import('@/features/admin/pages/OwnerAiPage').then((m) => ({ default: m.OwnerAiPage })),
)
const OwnerAutomationPage = lazy(() =>
  import('@/features/admin/pages/OwnerAutomationPage').then((m) => ({
    default: m.OwnerAutomationPage,
  })),
)
const OwnerSecurityPage = lazy(() =>
  import('@/features/admin/pages/OwnerSecurityPage').then((m) => ({
    default: m.OwnerSecurityPage,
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
const ProfileSettingsPage = lazy(() =>
  import('@/features/settings/pages/ProfileSettingsPage').then((m) => ({
    default: m.ProfileSettingsPage,
  })),
)
const WorkspaceSettingsPage = lazy(() =>
  import('@/features/settings/pages/WorkspaceSettingsPage').then((m) => ({
    default: m.WorkspaceSettingsPage,
  })),
)
const SecuritySettingsPage = lazy(() =>
  import('@/features/settings/pages/SecuritySettingsPage').then((m) => ({
    default: m.SecuritySettingsPage,
  })),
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
        <Route path="/" element={<Lazy><LandingPage /></Lazy>} />
        <Route path="/pricing" element={<Lazy><PricingPage /></Lazy>} />
        <Route path="/login" element={<Lazy><LoginPage /></Lazy>} />
        <Route path="/register" element={<Lazy><RegisterPage /></Lazy>} />
        <Route path="/forgot-password" element={<Lazy><ForgotPasswordPage /></Lazy>} />
        <Route path="/reset-password" element={<Lazy><ResetPasswordPage /></Lazy>} />
        <Route path="/unauthorized" element={<Lazy><UnauthorizedPage /></Lazy>} />
      </Route>

      <Route element={<RequireAuth />}>
        <Route path="/onboarding" element={<Lazy><OnboardingPage /></Lazy>} />
      </Route>

      <Route element={<RequireAuth />}>
        <Route element={<RequireOnboardingComplete />}>
          <Route path="/app" element={<AppLayout />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<Lazy><DashboardPage /></Lazy>} />
            <Route path="businesses" element={<Lazy><BusinessesPage /></Lazy>} />
            <Route path="businesses/new" element={<Lazy><BusinessCreatePage /></Lazy>} />
            <Route path="businesses/:businessId" element={<Lazy><BusinessDetailPage /></Lazy>} />
            <Route path="businesses/:businessId/edit" element={<Lazy><BusinessEditPage /></Lazy>} />
            <Route path="businesses/:businessId/settings" element={<Lazy><BusinessSettingsPage /></Lazy>} />
            <Route
              path="businesses/:businessId/campaigns"
              element={<Navigate to="/app/campaigns" replace />}
            />
            {/* alias for Prompt 09 URL structure */}
            <Route path="business/:businessId" element={<Lazy><BusinessDetailPage /></Lazy>} />
            <Route path="business/:businessId/settings" element={<Lazy><BusinessSettingsPage /></Lazy>} />
            <Route path="campaigns" element={<Lazy><CampaignsPage /></Lazy>} />
            <Route path="campaigns/new" element={<Lazy><CampaignCreatePage /></Lazy>} />
            <Route path="campaigns/:campaignId" element={<Lazy><CampaignDetailPage /></Lazy>} />
            <Route path="campaigns/:campaignId/edit" element={<Lazy><CampaignEditPage /></Lazy>} />
            <Route
              path="campaigns/:campaignId/automation"
              element={<Lazy><CampaignAutomationPage /></Lazy>}
            />
            <Route path="leads" element={<Lazy><LeadsPage /></Lazy>} />
            <Route path="leads/today" element={<Lazy><TodaysLeadsPage /></Lazy>} />
            <Route path="leads/:leadId" element={<Lazy><LeadDetailPage /></Lazy>} />
            <Route path="automation/history" element={<Lazy><AutomationHistoryPage /></Lazy>} />
            <Route path="verification" element={<Lazy><VerificationPage /></Lazy>} />
            <Route path="saved-leads" element={<Lazy><SavedLeadsPage /></Lazy>} />
            <Route path="analytics" element={<Lazy><AnalyticsPage /></Lazy>} />
            <Route element={<RequirePermission permission="team.view" />}>
              <Route path="team" element={<Lazy><TeamPage /></Lazy>} />
            </Route>
            <Route path="team/accept" element={<Lazy><AcceptInvitePage /></Lazy>} />
            <Route element={<RequirePermission permission="subscription.view" />}>
              <Route path="subscription" element={<Lazy><SubscriptionPage /></Lazy>} />
              <Route path="billing" element={<Lazy><BillingPage /></Lazy>} />
              <Route path="billing/usage" element={<Lazy><BillingUsagePage /></Lazy>} />
            </Route>
            <Route path="notifications" element={<Lazy><NotificationsPage /></Lazy>} />
            <Route path="settings" element={<Lazy><SettingsPage /></Lazy>} />
            <Route path="settings/profile" element={<Lazy><ProfileSettingsPage /></Lazy>} />
            <Route path="settings/workspace" element={<Lazy><WorkspaceSettingsPage /></Lazy>} />
            <Route path="settings/security" element={<Lazy><SecuritySettingsPage /></Lazy>} />
          </Route>
        </Route>
      </Route>

      <Route element={<RequireAuth />}>
        <Route element={<RequireOnboardingComplete />}>
          <Route path="/checkout/:planId" element={<AppLayout />}>
            <Route index element={<Lazy><CheckoutPage /></Lazy>} />
            <Route path="result" element={<Lazy><CheckoutResultPage /></Lazy>} />
          </Route>
        </Route>
      </Route>

      <Route element={<RequireSuperAdmin />}>
        <Route path="/owner/billing" element={<Navigate to="/admin/billing" replace />} />
        <Route path="/owner/revenue" element={<Navigate to="/admin/revenue" replace />} />
        <Route path="/owner/customers" element={<Navigate to="/admin/customers" replace />} />
        <Route path="/owner/plans" element={<Navigate to="/admin/plans" replace />} />
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Lazy><AdminOverviewPage /></Lazy>} />
          <Route path="users" element={<Lazy><AdminUsersPage /></Lazy>} />
          <Route path="tenants" element={<Lazy><AdminTenantsPage /></Lazy>} />
          <Route path="businesses" element={<Lazy><AdminBusinessesPage /></Lazy>} />
          <Route path="campaigns" element={<Lazy><AdminCampaignsPage /></Lazy>} />
          <Route path="leads" element={<Lazy><AdminLeadsPage /></Lazy>} />
          <Route path="plans" element={<Lazy><AdminPlansPage /></Lazy>} />
          <Route path="credits" element={<Lazy><AdminCreditsPage /></Lazy>} />
          <Route path="billing" element={<Lazy><OwnerBillingPage /></Lazy>} />
          <Route path="revenue" element={<Lazy><OwnerRevenuePage /></Lazy>} />
          <Route path="customers" element={<Lazy><OwnerCustomersPage /></Lazy>} />
          <Route path="discovery" element={<Lazy><OwnerDiscoveryPage /></Lazy>} />
          <Route path="ai" element={<Lazy><OwnerAiPage /></Lazy>} />
          <Route path="automation" element={<Lazy><OwnerAutomationPage /></Lazy>} />
          <Route path="security" element={<Lazy><OwnerSecurityPage /></Lazy>} />
          <Route path="settings" element={<Lazy><AdminSettingsPage /></Lazy>} />
          <Route path="activity" element={<Lazy><AdminActivityPage /></Lazy>} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
