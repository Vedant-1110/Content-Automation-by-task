import { lazy, Suspense } from 'react'
import { Link, Navigate, Route, Routes } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { DashboardLayout } from '../layouts/DashboardLayout'
import { DashboardProviders, useDashboardSession } from '../providers/dashboard'
import { navigation } from './navigation'

const Overview = lazy(() => import('../features/overview/Overview'))

function DashboardBoundary() {
  const session = useDashboardSession()
  if (session.status === 'loading') return <main className="route-state" role="status">Loading session…</main>
  if (session.status !== 'authenticated') {
    return <main className="route-state"><h1>Workspace access</h1><p>{session.status === 'expired' ? 'Your session has expired.' : 'A connected session is required to open the dashboard.'}</p></main>
  }
  return <DashboardLayout user={session.user} />
}

export function AppRoutes() {
  return (
    <DashboardProviders>
      <Suspense fallback={<main className="route-state" role="status">Loading dashboard…</main>}>
        <Routes>
          <Route path="/" element={<Navigate replace to="/dashboard" />} />
          <Route path="/dashboard" element={<DashboardBoundary />}>
            <Route index element={<Overview />} />
            {navigation.slice(1).map(({ id, label, icon: Icon, description }) => (
              <Route key={id} path={id} element={
                <section className="placeholder">
                  <div className="placeholder-icon"><Icon size={24} /></div>
                  <h1>{label}</h1><p>{description}</p>
                  <p className="status neutral">Planned module · Preview only</p>
                  <Link className="text-link" to="/dashboard"><ArrowLeft size={15} /> Back to Overview</Link>
                </section>
              } />
            ))}
          </Route>
          <Route path="*" element={<main className="route-state"><h1>Page unavailable</h1><Link className="text-link" to="/dashboard">Back to Overview</Link></main>} />
        </Routes>
      </Suspense>
    </DashboardProviders>
  )
}
