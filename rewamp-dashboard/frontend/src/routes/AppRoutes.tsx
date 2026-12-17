import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useDashboard, UserRole } from '../providers/dashboard';
import { LoginPage } from '../features/auth/LoginPage';
import { AdminDashboard } from '../features/admin/AdminDashboard';
import { ConnectedAccountsPage } from '../features/accounts/ConnectedAccountsPage';
import { SmartInboxPage } from '../features/inbox/SmartInboxPage';
import { YoutubeWorkspace } from '../features/youtube/Workspace';
import { InstagramWorkspace } from '../features/instagram/Workspace';
import { FacebookWorkspace } from '../features/facebook/Workspace';
import { AutomationCenter } from '../features/automation/AutomationCenter';
import { TrendDiscoveryPage } from '../features/trends/TrendDiscoveryPage';
import { OnboardingPage } from '../features/onboarding/OnboardingPage';
import { NicheBriefPage } from '../features/niche-brief/NicheBriefPage';
import { ContentStudioPage } from '../features/studio/ContentStudioPage';
import { InstagramReelUploadPage } from '../features/videos/InstagramReelUploadPage';
import { AnalyticsPage } from '../features/analytics/AnalyticsPage';
import { ApproverDashboard } from '../features/approvals/ApproverDashboard';
import Overview from '../features/overview/Overview';
import { AccountSettingsPage } from '../features/settings/AccountSettingsPage';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { StrategyCenterPage } from '../features/strategy/StrategyCenterPage';
import { DmAutomationPage } from '../features/inbox/DmAutomationPage';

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
            <DashboardLayout>
              <Routes>
                <Route index element={<Overview />} />
                <Route path="accounts" element={<ConnectedAccountsPage />} />
                <Route path="inbox" element={<SmartInboxPage />} />
                <Route path="dm-automation" element={<DmAutomationPage />} />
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
                <Route path="facebook" element={<FacebookWorkspace />} />
                <Route path="instagram-upload" element={<InstagramReelUploadPage />} />
                <Route path="calendar" element={<StrategyCenterPage defaultTab="calendar" />} />
                <Route path="analytics" element={<AnalyticsPage />} />
                <Route
                  path="settings"
                  element={<AccountSettingsPage />}
                />
                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Routes>
            </DashboardLayout>
          </RequireAuth>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
