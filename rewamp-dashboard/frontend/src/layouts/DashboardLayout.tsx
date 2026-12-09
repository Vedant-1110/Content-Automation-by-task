import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useOutletContext } from 'react-router-dom'
import {
  ArrowRight, Bell, ChevronDown, ChevronRight, ChevronsUpDown, Command, Menu, Moon,
  PanelLeftClose, PanelLeftOpen, Search, Settings, Sun, X,
} from 'lucide-react'
import { IconButton, Modal } from '../components/ui/Controls'
import { getOverview, workspaces } from '../mocks/workspace'
import { useTheme } from '../providers/dashboard'
import { navigation } from '../routes/navigation'

type User = { name: string; initials: string; role: string }
type Scope = { user: User; creator: (typeof workspaces)[number]['creators'][number] }

export const useDashboardScope = () => useOutletContext<Scope>()

function ScopeSelect({ label, value, onChange, options, children, icon }: {
  label: string
  value: string
  onChange: (value: string) => void
  options: { id: string; name: string }[]
  children: ReactNode
  icon: ReactNode
}) {
  return (
    <label className="scope-select">
      {children}{icon}
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
      </select>
    </label>
  )
}

export function DashboardLayout({ user }: { user: User }) {
  const location = useLocation()
  const [workspaceId, setWorkspaceId] = useState(() => localStorage.getItem('rewamp-workspace'))
  const [creatorId, setCreatorId] = useState(() => localStorage.getItem('rewamp-creator'))
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('rewamp-sidebar') === 'collapsed')
  const [overlay, setOverlay] = useState<'search' | 'nav' | 'alerts' | 'profile' | null>(null)
  const [query, setQuery] = useState('')
  const { theme, toggleTheme } = useTheme()
  const workspace = workspaces.find(({ id }) => id === workspaceId) ?? workspaces[0]
  const creator = workspace.creators.find(({ id }) => id === creatorId) ?? workspace.creators[0]
  const current = navigation.find(({ path }) => path === location.pathname) ?? navigation[0]
  const searchResults = navigation.filter(({ label, description }) => `${label} ${description}`.toLowerCase().includes(query.trim().toLowerCase()))

  useEffect(() => {
    localStorage.setItem('rewamp-workspace', workspace.id)
    localStorage.setItem('rewamp-creator', creator.id)
    localStorage.setItem('rewamp-sidebar', collapsed ? 'collapsed' : 'expanded')
  }, [workspace.id, creator.id, collapsed])

  useEffect(() => {
    document.title = `${current.label} · Rewamp`
  }, [current.label])

  useEffect(() => {
    function openSearch(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setQuery('')
        setOverlay('search')
      }
    }
    window.addEventListener('keydown', openSearch)
    return () => window.removeEventListener('keydown', openSearch)
  }, [])

  const closeOverlay = () => setOverlay(null)
  function sidebar() {
    return (
      <>
        <div className="brand-row">
          <Link to="/dashboard" className="brand" onClick={closeOverlay} aria-label="Rewamp Overview">
            <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
            <span className="brand-name">rewamp<span>.</span></span>
          </Link>
          <IconButton className="collapse-toggle" label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(!collapsed)}>
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </IconButton>
          <IconButton className="drawer-close" label="Close navigation" onClick={closeOverlay}><X size={18} /></IconButton>
        </div>
        <div className="workspace-control">
          <ScopeSelect label="Workspace" value={workspace.id} onChange={setWorkspaceId} options={workspaces} icon={<ChevronsUpDown size={15} className="scope-chevron" />}>
            <span className="workspace-avatar">{workspace.initials}</span>
            <span className="scope-copy"><strong>{workspace.name}</strong><small>Workspace</small></span>
          </ScopeSelect>
        </div>
        <nav className="sidebar-nav" aria-label="Dashboard navigation">
          <p className="nav-heading">Workspace</p>
          {navigation.slice(0, -1).map(({ id, path, label, icon: Icon }) => (
            <NavLink end key={id} to={path} title={label} aria-label={label} onClick={closeOverlay}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
            </NavLink>
          ))}
          <p className="nav-heading preferences-heading">Preferences</p>
          <NavLink end to="/dashboard/settings" title="Settings" aria-label="Settings" onClick={closeOverlay}>
            <Settings size={18} strokeWidth={1.8} /><span>Settings</span>
          </NavLink>
        </nav>
        <div className="sidebar-footer">
          <button type="button" className="profile-button" onClick={() => setOverlay('profile')} aria-label="Open profile">
            <span className="avatar">{user.initials}</span>
            <span className="scope-copy"><strong>{user.name}</strong><small>{user.role}</small></span>
            <ChevronsUpDown size={15} className="scope-chevron" />
          </button>
        </div>
      </>
    )
  }

  return (
    <div className={`dashboard-shell ${collapsed ? 'is-collapsed' : ''}`}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <aside className="sidebar">{sidebar()}</aside>
      <div className="dashboard-body">
        <header className="topbar">
          <div className="breadcrumbs">
            <IconButton className="mobile-toggle" label="Open navigation" onClick={() => setOverlay('nav')}><Menu size={21} /></IconButton>
            <Link className="breadcrumb-root" to="/dashboard">Workspace</Link><ChevronRight size={14} className="breadcrumb-root" />
            <span aria-current="page">{current.label}</span>
          </div>
          <div className="top-actions">
            <button type="button" className="search-trigger" aria-label="Search workspace" onClick={() => { setQuery(''); setOverlay('search') }}>
              <Search size={16} /><span>Search workspace</span><kbd><Command size={11} /> K</kbd>
            </button>
            <ScopeSelect label="Creator" value={creator.id} onChange={setCreatorId} options={workspace.creators} icon={<ChevronDown size={14} className="scope-chevron" />}>
              <span className="creator-avatar">{creator.initials}</span><span className="creator-name">{creator.name}</span>
            </ScopeSelect>
            <div className="top-divider" />
            <IconButton label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'} onClick={toggleTheme}>
              {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
            </IconButton>
            <IconButton label="Notifications" onClick={() => setOverlay('alerts')}>
              <Bell size={18} />{getOverview(creator.id).attention.length > 0 && <span className="notification-dot" />}
            </IconButton>
            <button type="button" className="avatar top-avatar" aria-label="Open profile" onClick={() => setOverlay('profile')}>{user.initials}</button>
          </div>
        </header>
        <main id="main-content" className="dashboard-main" tabIndex={-1}>
          <Outlet context={{ user, creator } satisfies Scope} />
        </main>
      </div>
      <Modal label="Navigation" open={overlay === 'nav'} onClose={closeOverlay} className="drawer">{overlay === 'nav' && sidebar()}</Modal>
      <Modal label="Search workspace" open={overlay === 'search'} onClose={closeOverlay}>
        <div className="search-field"><Search size={19} /><input aria-label="Search dashboard destinations" placeholder="Search dashboard destinations…" value={query} onChange={(event) => setQuery(event.target.value)} autoFocus />
          <IconButton label="Close search" onClick={closeOverlay}><X size={18} /></IconButton>
        </div>
        <div className="modal-list">
          {searchResults.map(({ id, icon: Icon, path, label }) => <Link key={id} to={path} onClick={closeOverlay}><Icon size={17} />{label}<ArrowRight size={15} /></Link>)}
          {searchResults.length === 0 && <p className="empty-state">No destinations match your search.</p>}
        </div>
      </Modal>
      <Modal label="Notifications" open={overlay === 'alerts'} onClose={closeOverlay}>
        <div className="modal-header"><h2>Notifications</h2><IconButton label="Close notifications" onClick={closeOverlay}><X size={18} /></IconButton></div>
        <div className="modal-list">
          {getOverview(creator.id).attention.map((item) => <Link key={item.title} to={`/dashboard/${item.route}`} onClick={closeOverlay}><Bell size={16} />{item.title}<ArrowRight size={15} /></Link>)}
          {getOverview(creator.id).attention.length === 0 && <p className="empty-state">You’re all caught up.</p>}
        </div>
      </Modal>
      <Modal label="Profile" open={overlay === 'profile'} onClose={closeOverlay}>
        <div className="modal-header"><div><h2>{user.name}</h2><p>{user.role} · {workspace.name}</p></div><IconButton label="Close profile" onClick={closeOverlay}><X size={18} /></IconButton></div>
        <div className="modal-list"><Link to="/dashboard/settings" onClick={closeOverlay}>Workspace settings<ArrowRight size={15} /></Link></div>
      </Modal>
    </div>
  )
}
