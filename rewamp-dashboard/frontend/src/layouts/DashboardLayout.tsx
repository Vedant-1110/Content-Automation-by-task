import React, { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Link2,
  Activity,
  TrendingUp,
  Sparkles,
  Video,
  Calendar,
  BarChart3,
  MessageSquare,
  Settings,
  LogOut,
  Sun,
  Moon,
  Menu,
  X,
  Shield,
  Layers,
  Globe,
  Target,
  Bot,
} from 'lucide-react';
import { useDashboard } from '../providers/dashboard';
import { apiFetch } from '../lib/api';

interface NavItem {
  to: string;
  label: string;
  icon: React.ElementType;
  end?: boolean;
}

const USER_NAV: NavItem[] = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/dashboard/accounts', label: 'Connected Accounts', icon: Link2 },
  { to: '/dashboard/inbox', label: 'Smart Inbox', icon: MessageSquare },
  { to: '/dashboard/trends', label: 'Trend Discovery', icon: TrendingUp },
  { to: '/dashboard/automation', label: 'Automation Center', icon: Video },
  { to: '/dashboard/niche-brief', label: 'Niche Brief', icon: Layers },
  { to: '/dashboard/strategy', label: 'Strategy Center', icon: Target },
  { to: '/dashboard/dm-automation', label: 'DM Automation', icon: Bot },
  { to: '/dashboard/studio', label: 'Content Studio', icon: Sparkles },
  { to: '/dashboard/facebook', label: 'Facebook Automation', icon: Globe },
  { to: '/dashboard/calendar', label: 'Publishing', icon: Calendar },
  { to: '/dashboard/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/dashboard/settings', label: 'Settings', icon: Settings },
];

const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'System Overview', icon: Shield, end: true },
  { to: '/admin/users', label: 'User Management', icon: Users },
  { to: '/admin/accounts', label: 'All Accounts', icon: Link2 },
  { to: '/admin/sync', label: 'Sync & Jobs', icon: Activity },
];

export function useDashboardScope() {
  const { selectedAccountId, setSelectedAccountId, session } = useDashboard();
  const user = session.status === 'authenticated' ? session.user : { id: 'guest', name: 'Creator', email: '' };
  return {
    scope: selectedAccountId,
    setScope: setSelectedAccountId,
    creatorId: selectedAccountId,
    setCreatorId: setSelectedAccountId,
    creator: { id: user.id, name: user.name, handle: user.email },
    user,
  };
}

export function DashboardLayout({
  children,
  isAdmin = false,
}: {
  children: React.ReactNode;
  isAdmin?: boolean;
}) {
  const { session, theme, toggleTheme, logout, selectedAccountId, setSelectedAccountId } = useDashboard();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [accounts, setAccounts] = useState<Array<{ id: string; name: string; platform: string }>>([]);

  useEffect(() => {
    if (!isAdmin && session.status === 'authenticated') {
      apiFetch<{ accounts: Array<{ id: string; name: string; platform: string }> }>('/accounts')
        .then((d) => setAccounts(d.accounts))
        .catch(() => {});
    }
  }, [isAdmin, session.status]);

  const navItems = isAdmin ? ADMIN_NAV : USER_NAV;

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 transform transition-transform lg:translate-x-0 lg:static flex flex-col ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-semibold">Rewamp AI</div>
              <div className="text-[11px] text-slate-500">{isAdmin ? 'Admin Console' : 'Creator Studio'}</div>
            </div>
          </div>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden text-slate-500">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          {session.status === 'authenticated' && (
            <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
              <div className="text-xs font-medium truncate">{session.user.name}</div>
              <div className="text-[11px] text-slate-500 truncate">{session.user.email}</div>
            </div>
          )}
          <button
            onClick={() => void handleLogout()}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-4 lg:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
              <Menu className="h-5 w-5" />
            </button>
            {!isAdmin && (
              <select
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                <option value="all">All Connected Accounts</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.platform})
                  </option>
                ))}
              </select>
            )}
          </div>

          <button
            onClick={toggleTheme}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Toggle theme"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </header>

        <main className="flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
