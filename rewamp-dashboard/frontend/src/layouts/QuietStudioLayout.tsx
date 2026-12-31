import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Calendar,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Compass,
  FileText,
  FolderCheck,
  Home,
  Inbox,
  Layers,
  Link2,
  LogOut,
  Menu as MenuIcon,
  Moon,
  Plus,
  Search,
  Settings,
  Shield,
  Sun,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useDashboard } from '../providers/dashboard';
import { Sheet } from '../components/ui';
import { NotificationBell } from '../components/ui/NotificationBell';

interface NavEntry {
  id: string;
  to: string;
  label: string;
  icon: typeof Home;
}

interface NavGroup {
  label: string;
  items: NavEntry[];
}

const CREATOR_GROUPS: NavGroup[] = [
  {
    label: 'START',
    items: [
      { id: 'home', to: '/dashboard', label: 'Home', icon: Home },
      { id: 'discover', to: '/dashboard/trends', label: 'Discover Ideas', icon: Compass },
      { id: 'niches', to: '/dashboard/niches', label: 'Niches', icon: Layers },
    ],
  },
  {
    label: 'CREATE',
    items: [
      { id: 'create', to: '/dashboard/create', label: 'Create Content', icon: Plus },
      { id: 'drafts', to: '/dashboard/drafts', label: 'Drafts', icon: FileText },
    ],
  },
  {
    label: 'MANAGE',
    items: [
      { id: 'calendar', to: '/dashboard/content?tab=calendar', label: 'Content Calendar', icon: Calendar },
      { id: 'published', to: '/dashboard/content', label: 'Published Content', icon: FolderCheck },
      { id: 'inbox', to: '/dashboard/inbox', label: 'Inbox & Automations', icon: Inbox },
    ],
  },
  {
    label: 'IMPROVE',
    items: [
      { id: 'insights', to: '/dashboard/insights', label: 'Analytics', icon: BarChart3 },
    ],
  },
  {
    label: 'CONFIGURATION',
    items: [
      { id: 'accounts', to: '/dashboard/settings?tab=accounts', label: 'Connected Accounts', icon: Link2 },
      { id: 'settings', to: '/dashboard/settings', label: 'Settings', icon: Settings },
    ],
  },
];

function isNavEntryActive(id: string, pathname: string, search: string): boolean {
  const params = new URLSearchParams(search);
  switch (id) {
    case 'home':
      return pathname === '/dashboard';
    case 'discover':
      return pathname.startsWith('/dashboard/trends');
    case 'niches':
      return (
        pathname.startsWith('/dashboard/niches') ||
        pathname.startsWith('/dashboard/niche-brief') ||
        (pathname === '/dashboard/settings' && params.get('tab') === 'niches')
      );
    case 'create':
      return pathname === '/dashboard/create' || pathname.startsWith('/dashboard/composer');
    case 'drafts':
      return (
        pathname === '/dashboard/drafts' ||
        (pathname === '/dashboard/content' && params.get('status') === 'draft')
      );
    case 'calendar':
      return pathname === '/dashboard/content' && params.get('tab') === 'calendar';
    case 'published':
      return (
        pathname === '/dashboard/content' &&
        params.get('tab') !== 'calendar' &&
        params.get('status') !== 'draft'
      );
    case 'inbox':
      return pathname.startsWith('/dashboard/inbox');
    case 'insights':
      return pathname.startsWith('/dashboard/insights');
    case 'accounts':
      return pathname === '/dashboard/settings' && params.get('tab') === 'accounts';
    case 'settings':
      return (
        pathname === '/dashboard/settings' &&
        params.get('tab') !== 'accounts' &&
        params.get('tab') !== 'niches'
      );
    case 'approvals':
      return pathname.startsWith('/approvals');
    case 'admin':
      return pathname.startsWith('/admin');
    default:
      return pathname === id;
  }
}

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
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchDrafts, setSearchDrafts] = useState<
    Array<{ id: string; title: string; status: string }>
  >([]);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [accountMenuOpen]);

  // Global Cmd/Ctrl+K shortcut for quick workspace navigation & draft search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!searchOpen) return;
    window.setTimeout(() => searchInputRef.current?.focus(), 20);
    if (session.status === 'authenticated' && session.user.role !== 'APPROVER') {
      void apiFetch<{
        items?: Array<{ id: string; title: string; status: string }>;
        history?: Array<{ id: string; title: string; status: string }>;
      }>('/automation/history?light=1&limit=20')
        .then((res) => setSearchDrafts(res.items || res.history || []))
        .catch(() => {});
    }
  }, [searchOpen, session]);

  const role = session.status === 'authenticated' ? session.user.role : 'USER';
  const isAdmin = role === 'ADMIN';
  const isApprover = role === 'APPROVER' || role === 'ADMIN';
  const showCreatorNav = role !== 'APPROVER';
  const userName = session.status === 'authenticated' ? session.user.name || session.user.email : '';

  const sidebarWidth = collapsed ? 'w-16' : 'w-[240px]';
  const userInitials = (userName || 'U')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const navGroups = useMemo(() => {
    const groups: NavGroup[] = showCreatorNav ? [...CREATOR_GROUPS] : [];
    const roleItems: NavEntry[] = [];
    if (isApprover) {
      roleItems.push({ id: 'approvals', to: '/approvals', label: 'Approvals', icon: CheckSquare });
    }
    if (isAdmin) {
      roleItems.push({ id: 'admin', to: '/admin', label: 'Admin', icon: Shield });
    }
    if (roleItems.length > 0) {
      groups.push({ label: 'WORKSPACE', items: roleItems });
    }
    return groups;
  }, [showCreatorNav, isApprover, isAdmin]);

  const flatDestinations = useMemo(() => navGroups.flatMap((g) => g.items), [navGroups]);

  const filteredDestinations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return flatDestinations;
    return flatDestinations.filter((d) => d.label.toLowerCase().includes(q));
  }, [flatDestinations, searchQuery]);

  const filteredDrafts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return searchDrafts.slice(0, 5);
    return searchDrafts.filter((d) => (d.title || '').toLowerCase().includes(q)).slice(0, 8);
  }, [searchDrafts, searchQuery]);

  return (
    <div className="min-h-dvh bg-[var(--qs-bg)] text-[var(--qs-text)] flex flex-col md:flex-row">
      {/* Desktop / Tablet Sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 border-r border-[var(--qs-divider)] bg-[var(--qs-surface)] sticky top-0 h-dvh transition-[width] duration-150 ${sidebarWidth}`}
      >
        <div className="flex h-16 items-center justify-between px-3 shrink-0">
          <Link to={showCreatorNav ? '/dashboard' : '/approvals'} className="flex items-center gap-2.5 min-w-0">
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

        <nav aria-label="Main navigation" className="flex-1 px-3 py-2 space-y-5 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {navGroups.map((group) => (
            <div key={group.label} className="space-y-1.5">
              {!collapsed ? (
                <p className="px-2.5 text-[10px] font-bold tracking-[0.09em] uppercase text-[var(--qs-text-secondary)]">
                  {group.label}
                </p>
              ) : (
                <div className="mx-2 my-1 border-t-2 border-[var(--qs-divider)]/25" />
              )}
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = isNavEntryActive(item.id, location.pathname, location.search);
                  return (
                    <Link
                      key={item.id}
                      to={item.to}
                      title={item.label}
                      className={`flex h-9 items-center ${
                        collapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5'
                      } rounded-[var(--qs-radius-control)] border text-[13px] transition-colors duration-150 ${
                        active
                          ? 'bg-[var(--qs-accent-soft)] text-[var(--qs-accent)] border-transparent font-medium'
                          : 'border-transparent text-[var(--qs-text-secondary)] hover:bg-[var(--qs-raised)] hover:text-[var(--qs-text)] font-medium'
                      }`}
                    >
                      <Icon className="h-[17px] w-[17px] shrink-0" />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t-2 border-[var(--qs-divider)]/20 p-2.5 space-y-1.5 shrink-0">
          <div className={`flex ${collapsed ? 'flex-col items-center gap-1' : 'items-center gap-1'}`}>
            <div className="flex-1 min-w-0" ref={accountMenuRef}>
              <div className="relative">
                {accountMenuOpen && (
                  <div
                    role="menu"
                    className={`absolute bottom-full mb-2 z-50 rounded-xl border border-black/10 dark:border-white/10 bg-[var(--qs-surface)] p-1.5 shadow-lg transition-all duration-150 ${
                      collapsed ? 'left-0 w-48' : 'inset-x-0'
                    }`}
                  >
                    {showCreatorNav && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          navigate('/dashboard/settings');
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--qs-text)] hover:bg-[var(--qs-raised)] transition-colors"
                      >
                        <Settings className="h-4 w-4 text-[var(--qs-text-secondary)] shrink-0" />
                        <span>Profile &amp; Settings</span>
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        logout();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors"
                    >
                      <LogOut className="h-4 w-4 shrink-0" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((o) => !o)}
                  aria-expanded={accountMenuOpen}
                  aria-haspopup="menu"
                  title={userName || 'Account'}
                  className={`flex w-full items-center ${
                    collapsed
                      ? 'justify-center py-1 rounded-lg hover:bg-[var(--qs-raised)]/60'
                      : 'justify-between gap-2 rounded-lg border border-black/10 dark:border-white/10 bg-[var(--qs-raised)]/50 hover:bg-[var(--qs-raised)] px-2 py-1.5'
                  } transition-colors`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--qs-accent-soft)] text-[11px] font-semibold text-[var(--qs-accent)]">
                      {userInitials}
                    </span>
                    {!collapsed && (
                      <div className="min-w-0 flex-1 text-left leading-tight">
                        <p className="text-xs font-semibold text-[var(--qs-text)] truncate">
                          {userName || 'Account'}
                        </p>
                        {session.status === 'authenticated' && session.user.email && (
                          <p className="text-[10px] text-[var(--qs-text-secondary)] truncate">
                            {session.user.email}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                  {!collapsed && (
                    <ChevronsUpDown className="h-3.5 w-3.5 text-[var(--qs-text-secondary)] shrink-0" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--qs-text-secondary)] hover:bg-[var(--qs-raised)]/60 hover:text-[var(--qs-text)] transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 pb-24 md:pb-0">
        <div className="mx-auto max-w-[1360px] px-4 pt-3.5 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-3">
          <Link to={showCreatorNav ? '/dashboard' : '/approvals'} className="md:hidden flex items-center gap-2 min-w-0 text-base font-bold tracking-tight">
            <span className="brand-mark shrink-0 scale-90" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="truncate">
              Rewamp<span className="text-[var(--qs-accent)]">AI</span>
            </span>
          </Link>

          <div className="hidden md:flex items-center gap-2 text-xs text-[var(--qs-text-secondary)]">
            <span className="font-semibold text-[var(--qs-text)]">Discover</span>
            <span>→</span>
            <span className="font-semibold text-[var(--qs-text)]">Create</span>
            <span>→</span>
            <span className="font-semibold text-[var(--qs-text)]">Manage</span>
            <span>→</span>
            <span className="font-semibold text-[var(--qs-text)]">Improve</span>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 ml-auto shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Quick search"
              className="inline-flex items-center gap-2 h-9 rounded-[var(--qs-radius-control)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] px-2.5 sm:px-3 text-xs font-medium text-[var(--qs-text-secondary)] hover:bg-[var(--qs-raised)] hover:text-[var(--qs-text)] transition-colors"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Quick jump</span>
              <kbd className="hidden lg:inline rounded-[var(--qs-radius-chip)] border border-[var(--qs-divider)]/40 px-1.5 py-0.5 text-[10px] font-sans">
                Ctrl K
              </kbd>
            </button>
            <NotificationBell align="right" />
          </div>
        </div>

        <div className="mx-auto max-w-[1360px] px-4 pb-10 pt-4 sm:px-6 lg:px-8 sm:pb-16">{children}</div>
      </main>

      {/* Global Search / Command Palette */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 pt-16 px-4"
          onClick={() => setSearchOpen(false)}
        >
          <div
            role="dialog"
            aria-label="Quick search"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] shadow-[var(--qs-shadow)] overflow-hidden"
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--qs-divider)] px-4 py-3">
              <Search className="h-4 w-4 text-[var(--qs-text-secondary)] shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Jump to any page or open a recent draft..."
                className="flex-1 bg-transparent text-sm text-[var(--qs-text)] focus:outline-none"
              />
              <button
                type="button"
                aria-label="Close search"
                onClick={() => setSearchOpen(false)}
                className="rounded p-1 text-[var(--qs-text-secondary)] hover:bg-[var(--qs-raised)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto p-2 space-y-3">
              <div>
                <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--qs-text-secondary)]">
                  Pages
                </p>
                <div className="space-y-0.5">
                  {filteredDestinations.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          setSearchQuery('');
                          navigate(item.to);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-[var(--qs-text)] hover:bg-[var(--qs-accent-soft)] hover:text-[var(--qs-accent)]"
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {filteredDrafts.length > 0 && (
                <div>
                  <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--qs-text-secondary)]">
                    Recent Content &amp; Drafts
                  </p>
                  <div className="space-y-0.5">
                    {filteredDrafts.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          setSearchQuery('');
                          navigate(`/dashboard/composer/${d.id}`);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs text-[var(--qs-text)] hover:bg-[var(--qs-raised)]"
                      >
                        <span className="truncate font-medium">{d.title || 'Untitled post'}</span>
                        <span className="text-[10px] uppercase text-[var(--qs-text-secondary)] shrink-0">
                          {d.status}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 flex min-h-16 items-center justify-around border-t border-[var(--qs-divider)] bg-[var(--qs-surface)] px-2 pb-[env(safe-area-inset-bottom)]"
      >
        <Link
          to={showCreatorNav ? '/dashboard' : '/approvals'}
          className={`flex flex-col items-center justify-center gap-0.5 min-w-[44px] min-h-[44px] text-[11px] ${
            isNavEntryActive(showCreatorNav ? 'home' : 'approvals', location.pathname, location.search)
              ? 'text-[var(--qs-accent)] font-semibold'
              : 'text-[var(--qs-text-secondary)]'
          }`}
        >
          <Home className="h-5 w-5" />
          <span>{showCreatorNav ? 'Home' : 'Approvals'}</span>
        </Link>
        {showCreatorNav && (
          <>
            <Link
              to="/dashboard/trends"
              className={`flex flex-col items-center justify-center gap-0.5 min-w-[44px] min-h-[44px] text-[11px] ${
                isNavEntryActive('discover', location.pathname, location.search)
                  ? 'text-[var(--qs-accent)] font-semibold'
                  : 'text-[var(--qs-text-secondary)]'
              }`}
            >
              <Compass className="h-5 w-5" />
              <span>Discover</span>
            </Link>
            <Link
              to="/dashboard/create"
              aria-label="Create Content"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-transparent bg-[var(--qs-primary-fill)] text-[var(--qs-primary-fg)] shadow-md hover:bg-[var(--qs-accent-hover)] transition-colors"
            >
              <Plus className="h-5 w-5" />
            </Link>
            <Link
              to="/dashboard/content"
              className={`flex flex-col items-center justify-center gap-0.5 min-w-[44px] min-h-[44px] text-[11px] ${
                isNavEntryActive('published', location.pathname, location.search) ||
                isNavEntryActive('calendar', location.pathname, location.search)
                  ? 'text-[var(--qs-accent)] font-semibold'
                  : 'text-[var(--qs-text-secondary)]'
              }`}
            >
              <FolderCheck className="h-5 w-5" />
              <span>Content</span>
            </Link>
          </>
        )}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 min-w-[44px] min-h-[44px] text-[11px] text-[var(--qs-text-secondary)]"
        >
          <MenuIcon className="h-5 w-5" />
          <span>More</span>
        </button>
      </nav>

      <Sheet open={moreOpen} onClose={() => setMoreOpen(false)} title="Menu">
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-[var(--qs-radius-control)] border border-[var(--qs-divider)] p-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--qs-accent-soft)] text-xs font-semibold text-[var(--qs-accent)]">
              {userInitials}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--qs-text)] truncate">
                {userName || 'Account'}
              </p>
              {session.status === 'authenticated' && session.user.email && (
                <p className="text-xs text-[var(--qs-text-secondary)] truncate">
                  {session.user.email}
                </p>
              )}
            </div>
          </div>

          {navGroups.map((group) => (
            <div key={group.label} className="space-y-1">
              <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-[var(--qs-text-secondary)]">
                {group.label}
              </p>
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      navigate(item.to);
                    }}
                    className="flex w-full items-center gap-3 rounded-[var(--qs-radius-control)] px-3 py-2.5 text-sm font-medium hover:bg-[var(--qs-raised)]"
                  >
                    <Icon className="h-4 w-4 text-[var(--qs-text-secondary)]" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}

          <div className="border-t border-[var(--qs-divider)] pt-2 space-y-1">
            <button
              type="button"
              onClick={() => toggleTheme()}
              className="flex w-full items-center gap-3 rounded-[var(--qs-radius-control)] px-3 py-2.5 text-sm font-medium hover:bg-[var(--qs-raised)]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              Appearance: {theme === 'dark' ? 'Dark' : 'Light'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                logout();
              }}
              className="flex w-full items-center gap-3 rounded-[var(--qs-radius-control)] px-3 py-2.5 text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </div>
      </Sheet>
    </div>
  );
}
