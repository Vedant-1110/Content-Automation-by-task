import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Compass,
  FolderKanban,
  Home,
  Inbox,
  Layers,
  LogOut,
  Menu as MenuIcon,
  Moon,
  Plus,
  Settings,
  Shield,
  Sun,
} from 'lucide-react';
import { useDashboard } from '../providers/dashboard';
import { Sheet } from '../components/ui';

const PRIMARY_NAV = [
  { to: '/dashboard', label: 'Home', icon: Home, end: true },
  { to: '/dashboard/trends', label: 'Discover', icon: Compass, end: false },
  { to: '/dashboard/content', label: 'Content', icon: FolderKanban, end: false },
  { to: '/dashboard/inbox', label: 'Inbox', icon: Inbox, end: false },
  { to: '/dashboard/insights', label: 'Insights', icon: BarChart3, end: false },
  { to: '/dashboard/settings?tab=niches', label: 'Niches', icon: Layers, end: false },
];

export function QuietStudioLayout({ children }: { children: ReactNode }) {
  const { session, theme, toggleTheme, logout } = useDashboard();
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('rewamp_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const toggleCollapsed = () => {
    setCollapsed((c) => {
      const next = !c;
      try {
        localStorage.setItem('rewamp_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };
  const [moreOpen, setMoreOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const isAdmin = session.status === 'authenticated' && session.user.role === 'ADMIN';
  const userName = session.status === 'authenticated' ? session.user.name || session.user.email : '';

  const sidebarWidth = collapsed ? 'w-16' : 'w-[232px]';
  const userInitials = (userName || 'U')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-dvh bg-[var(--qs-bg)] text-[var(--qs-text)] flex flex-col sm:flex-row">
      {/* Desktop / Tablet Sidebar */}
      <aside
        className={`hidden sm:flex flex-col shrink-0 border-r border-black/10 dark:border-white/10 bg-[var(--qs-surface)] sticky top-0 h-dvh transition-[width] duration-150 ${sidebarWidth}`}
      >
        <div className="flex h-16 items-center justify-between px-3">
          <Link to="/dashboard" className="flex items-center gap-2.5 min-w-0">
            <span className="brand-mark shrink-0" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            {!collapsed && (
              <span className="text-lg font-bold tracking-tight truncate">
                Rewamp<span className="text-[var(--qs-accent)]">AI</span>
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--qs-radius-control)] text-[var(--qs-text-secondary)] hover:bg-[var(--qs-raised)]"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <div className="px-3 pb-3">
          <Link
            to="/dashboard/create"
            className={`flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--qs-accent)] text-[var(--qs-accent-fg)] hover:bg-[var(--qs-accent-hover)] font-semibold text-sm transition-colors ${
              collapsed ? 'px-0' : 'px-3'
            }`}
            title="Create"
          >
            <Plus className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Create</span>}
          </Link>
        </div>

        <nav aria-label="Main navigation" className="flex-1 px-2 space-y-1 overflow-y-auto">
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                title={item.label}
                className={({ isActive }) =>
                  `flex h-10 items-center ${collapsed ? 'justify-center px-0' : 'gap-3 px-3'} rounded-lg text-sm transition-colors ${
                    isActive
                      ? 'bg-[var(--qs-accent-soft)] text-[var(--qs-accent)] font-medium'
                      : 'text-[var(--qs-text-secondary)] hover:bg-[var(--qs-raised)]/60 hover:text-[var(--qs-text)] font-normal'
                  }`
                }
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-black/10 dark:border-white/10 p-2 space-y-1">
          <NavLink
            to="/dashboard/settings"
            title="Settings"
            className={({ isActive }) =>
              `flex h-10 items-center ${collapsed ? 'justify-center px-0' : 'gap-3 px-3'} rounded-lg text-sm transition-colors ${
                isActive
                  ? 'bg-[var(--qs-accent-soft)] text-[var(--qs-accent)] font-medium'
                  : 'text-[var(--qs-text-secondary)] hover:bg-[var(--qs-raised)]/60 hover:text-[var(--qs-text)] font-normal'
              }`
            }
          >
            <Settings className="h-[18px] w-[18px] shrink-0" />
            {!collapsed && <span>Settings</span>}
          </NavLink>

          {isAdmin && (
            <NavLink
              to="/admin"
              title="Admin"
              className={({ isActive }) =>
                `flex h-10 items-center ${collapsed ? 'justify-center px-0' : 'gap-3 px-3'} rounded-lg text-sm transition-colors ${
                  isActive
                    ? 'bg-[var(--qs-accent-soft)] text-[var(--qs-accent)] font-medium'
                    : 'text-[var(--qs-text-secondary)] hover:bg-[var(--qs-raised)]/60 hover:text-[var(--qs-text)] font-normal'
                }`
              }
            >
              <Shield className="h-[18px] w-[18px] shrink-0" />
              {!collapsed && <span>Admin</span>}
            </NavLink>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={`Appearance: ${theme === 'dark' ? 'Dark' : 'Light'}`}
            className={`flex h-10 w-full items-center ${collapsed ? 'justify-center px-0' : 'gap-3 px-3'} rounded-lg text-sm text-[var(--qs-text-secondary)] hover:bg-[var(--qs-raised)]/60 hover:text-[var(--qs-text)] transition-colors`}
          >
            {theme === 'dark' ? (
              <Sun className="h-[18px] w-[18px] shrink-0" />
            ) : (
              <Moon className="h-[18px] w-[18px] shrink-0" />
            )}
            {!collapsed && (
              <span className="truncate">Appearance: {theme === 'dark' ? 'Dark' : 'Light'}</span>
            )}
          </button>

          <div
            className={`flex items-center ${collapsed ? 'justify-center' : 'gap-2.5 px-3'} py-1.5`}
          >
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--qs-accent-soft)] text-xs font-semibold text-[var(--qs-accent)]">
              {userInitials}
            </span>
            {!collapsed && (
              <span className="text-xs font-medium text-[var(--qs-text)] truncate">
                {userName || 'Account'}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => logout()}
            aria-label="Sign out"
            title="Sign out"
            className={`flex h-10 w-full items-center ${collapsed ? 'justify-center px-0' : 'gap-3 px-3'} rounded-lg text-sm text-[var(--qs-text-secondary)] hover:bg-[var(--qs-danger-bg)] hover:text-[var(--qs-danger)] transition-colors`}
          >
            <LogOut className="h-[18px] w-[18px] shrink-0" />
            {!collapsed && <span>Sign out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 pb-20 sm:pb-0">
        <div className="mx-auto max-w-[1200px] px-4 py-4 sm:px-6 sm:py-6">{children}</div>
      </main>

      {/* Mobile Bottom Bar */}
      <nav
        aria-label="Mobile navigation"
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 flex h-16 items-center justify-around border-t border-[var(--qs-divider)] bg-[var(--qs-surface)] px-2"
      >
        <Link
          to="/dashboard"
          className={`flex flex-col items-center justify-center gap-0.5 min-w-[44px] min-h-[44px] text-[11px] ${
            location.pathname === '/dashboard'
              ? 'text-[var(--qs-accent)] font-semibold'
              : 'text-[var(--qs-text-secondary)]'
          }`}
        >
          <Home className="h-5 w-5" />
          <span>Home</span>
        </Link>
        <Link
          to="/dashboard/content"
          className={`flex flex-col items-center justify-center gap-0.5 min-w-[44px] min-h-[44px] text-[11px] ${
            location.pathname.startsWith('/dashboard/content')
              ? 'text-[var(--qs-accent)] font-semibold'
              : 'text-[var(--qs-text-secondary)]'
          }`}
        >
          <FolderKanban className="h-5 w-5" />
          <span>Content</span>
        </Link>
        <Link
          to="/dashboard/create"
          aria-label="Create"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--qs-accent)] text-[var(--qs-accent-fg)] shadow-sm"
        >
          <Plus className="h-5 w-5" />
        </Link>
        <Link
          to="/dashboard/inbox"
          className={`flex flex-col items-center justify-center gap-0.5 min-w-[44px] min-h-[44px] text-[11px] ${
            location.pathname.startsWith('/dashboard/inbox')
              ? 'text-[var(--qs-accent)] font-semibold'
              : 'text-[var(--qs-text-secondary)]'
          }`}
        >
          <Inbox className="h-5 w-5" />
          <span>Inbox</span>
        </Link>
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 min-w-[44px] min-h-[44px] text-[11px] text-[var(--qs-text-secondary)]"
        >
          <MenuIcon className="h-5 w-5" />
          <span>More</span>
        </button>
      </nav>

      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              setMoreOpen(false);
              navigate('/dashboard/insights');
            }}
            className="flex w-full items-center gap-3 rounded-[var(--qs-radius-control)] px-3 py-3 text-sm font-medium hover:bg-[var(--qs-raised)]"
          >
            <BarChart3 className="h-4 w-4" />
            Insights
          </button>
          <button
            type="button"
            onClick={() => {
              setMoreOpen(false);
              navigate('/dashboard/settings');
            }}
            className="flex w-full items-center gap-3 rounded-[var(--qs-radius-control)] px-3 py-3 text-sm font-medium hover:bg-[var(--qs-raised)]"
          >
            <Settings className="h-4 w-4" />
            Settings
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                navigate('/admin');
              }}
              className="flex w-full items-center gap-3 rounded-[var(--qs-radius-control)] px-3 py-3 text-sm font-medium hover:bg-[var(--qs-raised)]"
            >
              <Shield className="h-4 w-4" />
              Admin
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMoreOpen(false);
              logout();
            }}
            className="flex w-full items-center gap-3 rounded-[var(--qs-radius-control)] px-3 py-3 text-sm font-medium text-[var(--qs-danger)] hover:bg-[var(--qs-danger-bg)]"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </Sheet>
    </div>
  );
}
