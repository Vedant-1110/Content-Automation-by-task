import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useDashboard, UserRole } from '../providers/dashboard';
import { LoginPage } from '../features/auth/LoginPage';
import { AdminDashboard } from '../features/admin/AdminDashboard';
import { ConnectedAccountsPage } from '../features/accounts/ConnectedAccountsPage';
import { SmartInboxPage } from '../features/inbox/SmartInboxPage';
import { TrendDiscoveryPage } from '../features/trends/TrendDiscoveryPage';
import { InstagramReelUploadPage } from '../features/videos/InstagramReelUploadPage';
import { OnboardingPage } from '../features/onboarding/OnboardingPage';
import { NicheBriefPage } from '../features/niche-brief/NicheBriefPage';
import { AnalyticsPage } from '../features/analytics/AnalyticsPage';
import { ApproverDashboard } from '../features/approvals/ApproverDashboard';
import Overview from '../features/overview/Overview';
import { DashboardLayout } from '../layouts/DashboardLayout';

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

function PlannedModule({ title, description }: { title: string; description: string }) {
  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white mb-2">{title}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">{description}</p>
      </div>
    </div>
  );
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
                <Route path="trends" element={<TrendDiscoveryPage />} />
                <Route path="videos" element={<InstagramReelUploadPage />} />
                <Route path="onboarding" element={<OnboardingPage />} />
                <Route path="niche-brief" element={<NicheBriefPage />} />
                <Route
                  path="studio"
                  element={
                    <PlannedModule
                      title="Content Studio"
                      description="AI content ideation, captions, hooks, and script drafting (Stage 3)."
                    />
                  }
                />
                <Route
                  path="videos"
                  element={
                    <PlannedModule
                      title="Video Creation"
                      description="Video concepts, storyboards, and asset management (Stage 3)."
                    />
                  }
                />
                <Route
                  path="calendar"
                  element={
                    <PlannedModule
                      title="Publishing Calendar"
                      description="Schedule and queue posts across connected social accounts (Stage 3)."
                    />
                  }
                />
                <Route path="analytics" element={<AnalyticsPage />} />
                <Route
                  path="settings"
                  element={
                    <PlannedModule
                      title="Profile & Settings"
                      description="Manage your workspace preferences and connected integrations."
                    />
                  }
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
