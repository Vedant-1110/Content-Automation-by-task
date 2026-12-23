import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useDashboard, UserRole } from '../providers/dashboard';
import { LoginPage } from '../features/auth/LoginPage';
import { AdminDashboard } from '../features/admin/AdminDashboard';
import { ConnectedAccountsPage } from '../features/accounts/ConnectedAccountsPage';
import { SmartInboxPage } from '../features/inbox/SmartInboxPage';
import { YoutubeWorkspace } from '../features/youtube/Workspace';
import { InstagramWorkspace } from '../features/instagram/Workspace';
import { AutomationCenter } from '../features/automation/AutomationCenter';
import { TrendDiscoveryPage } from '../features/trends/TrendDiscoveryPage';
import { OnboardingPage } from '../features/onboarding/OnboardingPage';
import { NicheBriefPage } from '../features/niche-brief/NicheBriefPage';
import { ContentStudioPage } from '../features/studio/ContentStudioPage';
import { InstagramReelUploadPage } from '../features/videos/InstagramReelUploadPage';
import { ApproverDashboard } from '../features/approvals/ApproverDashboard';
import Overview from '../features/overview/Overview';
import { AccountSettingsPage } from '../features/settings/AccountSettingsPage';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { QuietStudioLayout } from '../layouts/QuietStudioLayout';
import { useQuietStudioUi } from '../lib/uiFlag';
import { StrategyCenterPage } from '../features/strategy/StrategyCenterPage';
import { CreatePage } from '../features/composer/CreatePage';
import { ComposerPage } from '../features/composer/ComposerPage';
import { ContentPage } from '../features/content/ContentPage';
import { HomePage } from '../features/overview/HomePage';
import { InboxPage } from '../features/inbox/InboxPage';
import { InsightsPage } from '../features/strategy/InsightsPage';
import { SettingsPage } from '../features/settings/SettingsPage';

function RequireAuth({ children, allowedRoles }: { children: React.ReactNode; allowedRoles?: UserRole[] }) {
  const { session } = useDashboard();

  if (session.status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-sm text-slate-500">
        Loading workspace...
      </div>
    );
  }

  if (session.status === 'signed-out') {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(session.user.role)) {
    return <Navigate to={session.user.role === 'ADMIN' ? '/admin' : '/dashboard'} replace />;
  }

  return <>{children}</>;
}

export function AppRoutes() {
  const { session } = useDashboard();
  const [quietStudioUi] = useQuietStudioUi();

  return (
    <Routes>
      <Route
        path="/login"
        element={
          session.status === 'authenticated' ? (
            <Navigate
              to={
                session.user.role === 'ADMIN'
                  ? '/admin'
                  : session.user.role === 'APPROVER'
                    ? '/approvals'
                    : sessionStorage.getItem('just_registered')
                      ? '/onboarding'
                      : '/dashboard'
              }
              replace
            />
          ) : (
            <LoginPage />
          )
        }
      />

      <Route
        path="/"
        element={
          session.status === 'authenticated' ? (
            <Navigate to={session.user.role === 'ADMIN' ? '/admin' : '/dashboard'} replace />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />

      {/* Admin Routes */}
      <Route
        path="/admin/*"
        element={
          <RequireAuth allowedRoles={['ADMIN']}>
            <DashboardLayout isAdmin>
              <Routes>
                <Route index element={<AdminDashboard activeTab="overview" />} />
                <Route path="users" element={<AdminDashboard activeTab="users" />} />
                <Route path="accounts" element={<AdminDashboard activeTab="accounts" />} />
                <Route path="sync" element={<AdminDashboard activeTab="sync" />} />
                <Route path="*" element={<Navigate to="/admin" replace />} />
              </Routes>
            </DashboardLayout>
          </RequireAuth>
        }
      />

      {/* Standalone Creator Onboarding (first-time sign up, no dashboard sidebar) */}
      <Route
        path="/onboarding"
        element={
          <RequireAuth allowedRoles={['STRATEGIST', 'USER', 'ADMIN']}>
            <OnboardingPage />
          </RequireAuth>
        }
      />

      {/* Approver Routes */}
      <Route
        path="/approvals/*"
        element={
          <RequireAuth allowedRoles={['APPROVER', 'ADMIN']}>
            <DashboardLayout>
              <Routes>
                <Route index element={<ApproverDashboard />} />
                <Route path="*" element={<Navigate to="/approvals" replace />} />
              </Routes>
            </DashboardLayout>
          </RequireAuth>
        }
      />

      {/* User / Strategist Dashboard Routes */}
      <Route
        path="/dashboard/*"
        element={
          <RequireAuth allowedRoles={['STRATEGIST', 'USER', 'ADMIN']}>
            {quietStudioUi ? (
              <QuietStudioLayout>
                <Routes>
                  <Route index element={<HomePage />} />
                  <Route path="create" element={<CreatePage />} />
                  <Route path="composer" element={<ComposerPage />} />
                  <Route path="composer/:id" element={<ComposerPage />} />
                  <Route path="content" element={<ContentPage />} />
                  <Route path="inbox" element={<InboxPage />} />
                  <Route path="insights" element={<InsightsPage />} />
                  <Route path="settings" element={<SettingsPage />} />
                  {/* Legacy route redirects & fallbacks */}
                  <Route path="automation" element={<Navigate to="/dashboard/create" replace />} />
                  <Route path="trends" element={<TrendDiscoveryPage />} />
                  <Route path="niche-brief" element={<Navigate to="/dashboard/settings?tab=niches" replace />} />
                  <Route path="strategy" element={<Navigate to="/dashboard/insights?tab=strategy" replace />} />
                  <Route path="calendar" element={<Navigate to="/dashboard/content?tab=calendar" replace />} />
                  <Route path="analytics" element={<Navigate to="/dashboard/insights?tab=performance" replace />} />
                  <Route path="accounts" element={<Navigate to="/dashboard/settings?tab=accounts" replace />} />
                  <Route path="studio" element={<Navigate to="/dashboard/create" replace />} />
                  <Route path="youtube" element={<Navigate to="/dashboard/create?platform=youtube" replace />} />
                  <Route path="youtube/history" element={<Navigate to="/dashboard/content" replace />} />
                  <Route path="youtube/history/:contentId" element={<YoutubeWorkspace />} />
                  <Route path="youtube/drafts" element={<Navigate to="/dashboard/content" replace />} />
                  <Route path="onboarding" element={<OnboardingPage />} />
                  <Route path="instagram" element={<InstagramWorkspace />} />
                  <Route path="facebook" element={<Navigate to="/dashboard/create?platform=facebook" replace />} />
                  <Route path="instagram-upload" element={<Navigate to="/dashboard/create?platform=instagram" replace />} />
                  <Route path="*" element={<Navigate to="/dashboard" replace />} />
                </Routes>
              </QuietStudioLayout>
            ) : (
              <DashboardLayout>
                <Routes>
                  <Route index element={<Overview />} />
                  <Route path="accounts" element={<ConnectedAccountsPage />} />
                  <Route path="inbox" element={<SmartInboxPage />} />
                  <Route path="trends" element={<TrendDiscoveryPage />} />
                  <Route path="automation" element={<AutomationCenter />} />
                  <Route path="youtube" element={<Navigate to="/dashboard/automation?platform=youtube" replace />} />
                  <Route path="youtube/history" element={<YoutubeWorkspace />} />
                  <Route path="youtube/history/:contentId" element={<YoutubeWorkspace />} />
                  <Route path="youtube/drafts" element={<YoutubeWorkspace />} />
                  <Route path="onboarding" element={<OnboardingPage />} />
                  <Route path="niche-brief" element={<NicheBriefPage />} />
                  <Route path="strategy" element={<StrategyCenterPage />} />
                  <Route path="studio" element={<ContentStudioPage />} />
                  <Route path="instagram" element={<InstagramWorkspace />} />
                  <Route path="facebook" element={<Navigate to="/dashboard/automation?platform=facebook" replace />} />
                  <Route path="instagram-upload" element={<InstagramReelUploadPage />} />
                  <Route path="calendar" element={<StrategyCenterPage defaultTab="calendar" />} />
                  <Route path="analytics" element={<StrategyCenterPage defaultTab="profile" />} />
                  <Route path="settings" element={<AccountSettingsPage />} />
                  <Route path="*" element={<Navigate to="/dashboard" replace />} />
                </Routes>
              </DashboardLayout>
            )}
          </RequireAuth>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
