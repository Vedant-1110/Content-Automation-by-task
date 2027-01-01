import React, { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useDashboard, UserRole } from '../providers/dashboard';
import { LoginPage } from '../features/auth/LoginPage';
import { QuietStudioLayout } from '../layouts/QuietStudioLayout';

const AdminDashboard = lazy(() => import('../features/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));
const PrivacyPolicyPage = lazy(() => import('../features/legal/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage })));
const TermsOfServicePage = lazy(() => import('../features/legal/TermsOfServicePage').then((m) => ({ default: m.TermsOfServicePage })));
const DataDeletionPage = lazy(() => import('../features/legal/DataDeletionPage').then((m) => ({ default: m.DataDeletionPage })));
const YoutubeWorkspace = lazy(() => import('../features/youtube/Workspace').then((m) => ({ default: m.YoutubeWorkspace })));
const InstagramWorkspace = lazy(() => import('../features/instagram/Workspace').then((m) => ({ default: m.InstagramWorkspace })));
const TrendDiscoveryPage = lazy(() => import('../features/trends/TrendDiscoveryPage').then((m) => ({ default: m.TrendDiscoveryPage })));
const OnboardingPage = lazy(() => import('../features/onboarding/OnboardingPage').then((m) => ({ default: m.OnboardingPage })));
const CreatePage = lazy(() => import('../features/composer/CreatePage').then((m) => ({ default: m.CreatePage })));
const ComposerPage = lazy(() => import('../features/composer/ComposerPage').then((m) => ({ default: m.ComposerPage })));
const ContentPage = lazy(() => import('../features/content/ContentPage').then((m) => ({ default: m.ContentPage })));
const DraftsPage = lazy(() => import('../features/content/DraftsPage').then((m) => ({ default: m.DraftsPage })));
const HomePage = lazy(() => import('../features/overview/HomePage').then((m) => ({ default: m.HomePage })));
const InboxPage = lazy(() => import('../features/inbox/InboxPage').then((m) => ({ default: m.InboxPage })));
const InsightsPage = lazy(() => import('../features/strategy/InsightsPage').then((m) => ({ default: m.InsightsPage })));
const NichesPage = lazy(() => import('../features/niches/NichesPage').then((m) => ({ default: m.NichesPage })));
const SettingsPage = lazy(() => import('../features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));

function RouteFallback() {
  return (
    <div className="p-6 text-sm text-[var(--qs-text-secondary)]">Loading...</div>
  );
}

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
    <Suspense fallback={<RouteFallback />}>
      <Routes>
      <Route
        path="/login"
        element={
          session.status === 'authenticated' ? (
            <Navigate
              to={
                session.user.role === 'ADMIN'
                  ? '/admin'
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

      <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
      <Route path="/terms" element={<TermsOfServicePage />} />
      <Route path="/data-deletion" element={<DataDeletionPage />} />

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
            <QuietStudioLayout>
              <Routes>
                <Route index element={<AdminDashboard activeTab="overview" />} />
                <Route path="users" element={<AdminDashboard activeTab="users" />} />
                <Route path="accounts" element={<AdminDashboard activeTab="accounts" />} />
                <Route path="sync" element={<AdminDashboard activeTab="sync" />} />
                <Route path="*" element={<Navigate to="/admin" replace />} />
              </Routes>
            </QuietStudioLayout>
          </RequireAuth>
        }
      />

      {/* Standalone Creator Onboarding (first-time sign up, no dashboard sidebar) */}
      <Route
        path="/onboarding"
        element={
          <RequireAuth allowedRoles={['USER', 'ADMIN']}>
            <OnboardingPage />
          </RequireAuth>
        }
      />

      {/* Redirect legacy /approvals route to /dashboard */}
      <Route path="/approvals/*" element={<Navigate to="/dashboard" replace />} />

      {/* User Dashboard Routes */}
      <Route
        path="/dashboard/*"
        element={
          <RequireAuth allowedRoles={['USER', 'ADMIN']}>
            <QuietStudioLayout>
              <Routes>
                <Route index element={<HomePage />} />
                <Route path="create" element={<CreatePage />} />
                <Route path="composer" element={<ComposerPage />} />
                <Route path="composer/:id" element={<ComposerPage />} />
                <Route path="drafts" element={<DraftsPage />} />
                <Route path="content" element={<ContentPage />} />
                <Route path="inbox" element={<InboxPage />} />
                <Route path="insights" element={<InsightsPage />} />
                <Route path="niches" element={<NichesPage />} />
                <Route path="settings" element={<SettingsPage />} />
                {/* Legacy route redirects & fallbacks */}
                <Route path="automation" element={<Navigate to="/dashboard/create" replace />} />
                <Route path="trends" element={<TrendDiscoveryPage />} />
                <Route path="niche-brief" element={<Navigate to="/dashboard/niches" replace />} />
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
          </RequireAuth>
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  );
}
