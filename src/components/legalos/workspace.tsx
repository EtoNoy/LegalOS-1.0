import { useEffect, useState, type ReactNode } from 'react';
import { Link, useRouterState } from '@tanstack/react-router';
import { Search, PanelLeftClose, PanelLeftOpen, ChevronDown, ChevronRight, Bell, CircleHelp, Moon, Sun, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { clients, matters, navigation } from '@/lib/legalos/data';
import { Modal } from './primitives';

export function Workspace({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: state => state.location.pathname });
  const current = navigation.find(item => item.path === pathname)?.title ?? 'Overview';
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const [search, setSearch] = useState('');
  const [notifications, setNotifications] = useState(false);
  const [help, setHelp] = useState(false);
  useEffect(() => { setDark(localStorage.getItem('legalos-theme') === 'dark'); }, []);
  useEffect(() => { document.documentElement.classList.toggle('dark', dark); }, [dark]);
  useEffect(() => { setMobileOpen(false); setSearch(''); }, [pathname]);
  const toggleTheme = () => { const value = !dark; setDark(value); localStorage.setItem('legalos-theme', value ? 'dark' : 'light'); };
  const toggleSidebar = () => { if (window.innerWidth < 701) setMobileOpen(value => !value); else setCollapsed(value => !value); };
  const query = search.trim().toLowerCase();
  const results = [...clients.map(row => ({ name: row.name, id: row.id, path: '/clients' as const })), ...matters.map(row => ({ name: row.name, id: row.id, path: '/matters' as const }))].filter(row => `${row.name} ${row.id}`.toLowerCase().includes(query)).slice(0, 5);
  return <div className={`workspace ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
    {mobileOpen && <div className="mobile-backdrop" onClick={() => setMobileOpen(false)} aria-hidden="true"/>}
    <aside className="firm-sidebar" aria-label="Main navigation">
      <Link to="/" className="firm-brand"><span className="brand-symbol">L</span><div className="brand-copy"><div className="brand-name">LegalOS<span className="attention">.</span></div><div className="brand-subtitle">THE PRACTICE, REFINED.</div></div></Link>
      <div className="firm-switch"><span>Frontline Lawyers</span><ChevronDown size={13}/></div>
      <div className="nav-caption">WORKSPACE</div>
      <nav className="sidebar-nav">{navigation.slice(0, 10).map(item => <Link key={item.path} to={item.path} title={item.title} aria-current={pathname === item.path ? 'page' : undefined} className={`nav-link ${pathname === item.path ? 'active' : ''}`}><item.icon/><span className="nav-title">{item.title}</span>{item.path === '/communications' && <span className="nav-count">3</span>}</Link>)}</nav>
      <div className="nav-caption mt-6">MANAGEMENT</div><nav className="sidebar-nav">{navigation.slice(10).map(item => <Link key={item.path} to={item.path} title={item.title} aria-current={pathname === item.path ? 'page' : undefined} className={`nav-link ${pathname === item.path ? 'active' : ''}`}><item.icon/><span className="nav-title">{item.title}</span></Link>)}</nav>
      <div className="sidebar-bottom"><div className="sidebar-support"><Button variant="ghost" size="sm" className="px-0" onClick={() => setHelp(true)}><CircleHelp/>Help & resources</Button><ChevronRight size={12}/></div><div className="user-profile"><div className="avatar">SM</div><div className="profile-copy"><div className="text-xs">Sarah Mitchell</div><small>Principal solicitor · Sample</small></div></div></div>
    </aside>
    <div className="main-workspace"><header className="utility-header"><Button variant="ghost" size="icon" title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-label="Toggle navigation" onClick={toggleSidebar}>{collapsed ? <PanelLeftOpen size={16}/> : <PanelLeftClose size={16}/>}</Button><div className="breadcrumb">Workspace<ChevronRight size={10}/><span>{current}</span></div><label className="global-search"><Search size={15}/><input aria-label="Search LegalOS" placeholder="Search anything…" value={search} onChange={event => setSearch(event.target.value)}/>{search && <Button variant="ghost" size="icon" aria-label="Clear search" onClick={() => setSearch('')}><X/></Button>}</label><span className="utility-divider"/><span className="sample-label">SAMPLE WORKSPACE</span><Button variant="ghost" size="icon" title={dark ? 'Switch to light theme' : 'Switch to dark theme'} aria-label="Toggle theme" onClick={toggleTheme}>{dark ? <Sun size={16}/> : <Moon size={16}/>}</Button><Button variant="ghost" size="icon" aria-label="Notifications" title="Notifications" onClick={() => setNotifications(true)}><Bell size={16}/></Button></header>
      {query && <div className="search-results"><div className="eyebrow">Sample workspace results</div>{results.map(row => <Link key={row.id} to={row.path}>{row.name}<div className="table-subtext mono">{row.id}</div></Link>)}{results.length === 0 && <p>No clients or matters match “{search}”.</p>}</div>}
      <main className="page-content">{children}<footer className="footer"><span>Frontline Lawyers <span className="mx-2">/</span> LegalOS</span><span>All figures in AUD · Sample data</span></footer></main>
    </div>
    {notifications && <Modal title="Notifications" onClose={() => setNotifications(false)}><div className="notice-band">Sample notifications · Email and reminders are not connected.</div><div className="task-item"><div><h3>Property settlement deadline approaching</h3><p>MAT-2026-042 · 14 December 2026</p></div></div><div className="task-item"><div><h3>Invoice INV-2026-128 is overdue</h3><p>Olivia Bennett · $4,250.00</p></div></div><div className="task-item"><div><h3>New consultation on today’s schedule</h3><p>William Parker · 09:00</p></div></div></Modal>}
    {help && <Modal title="Help & resources" onClose={() => setHelp(false)}><p className="sample-note">LegalOS foundation for Frontline Lawyers. All names, matters and financial figures are synthetic. Department pages are available for review; accounts and external services are not connected.</p><p className="sample-note">Your external database can be connected through project settings. Source code can be connected to GitHub through the project’s GitHub settings.</p></Modal>}
  </div>;
}
