import {AssistantSurface} from './assistant-surface';
import { attentionCount } from './attention-count';
import {RecordDiscovery} from "./record-discovery";
import { ScheduleZoneContext } from './schedule-zone';
import { scheduleZone } from '@/lib/legalos/scheduling';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link, useRouterState, useNavigate } from '@tanstack/react-router';
import FirmAssistant from './firm-assistant';
import { Sparkles, Search, PanelLeftClose, PanelLeftOpen, ChevronDown, ChevronRight, Bell, Moon, Sun, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { clients, matters, navigation } from '@/lib/legalos/data';
import { Modal } from './primitives';
import { QuickAdd } from './quick-add';
import { useFirm } from './firm-context';
import { SidebarFirm } from './sidebar-firm';
import { supabase } from '@/integrations/supabase/client';
import { useQueryClient } from '@tanstack/react-query';
import { getDocumentActivity, getFirmDashboard, getUserPreferences, saveUserPreferences, searchFirmWorkspace } from '@/lib/legalos/firm.functions';
import { GlobalSearchContext, type GlobalSearchRequest, type SearchDestination } from './global-search-context';

type WorkspacePreferences = NonNullable<Awaited<ReturnType<typeof getUserPreferences>>>;
const defaultWorkspacePreferences: WorkspacePreferences = {
  theme: 'system',
  accent: 'forest',
  paletteMode: 'colour',
  accentIntensity: 55,
  customThemes: [],
  customThemeId: null,
  density: 'comfortable',
  timezone: 'Australia/Sydney',
  weekStart: 'monday',
  calendarView: 'week',
  dateFormat: 'dd/mm/yyyy',
  notifications: { tasks: true, court: true, enquiries: true, billing: true, documents: true },
  reducedMotion: false,
  highContrast: false,
};

export function Workspace({ children }: { children: ReactNode }) {
  const { firm, profile, userId, role } = useFirm();
  const navigate = useNavigate(); const queryClient = useQueryClient();
  const signOut = async () => { await queryClient.cancelQueries(); queryClient.clear(); const result = await supabase.auth.signOut(); if (result.error) return; await navigate({ to: '/auth', replace: true }); };
  const pathname = useRouterState({ select: state => state.location.pathname });
  const showSamplePages = pathname === '/sample' || navigation.some(item => item.group === 'preview' && item.path === pathname);
  const askPage = pathname === '/ask';
  const current = askPage?'Ask LegalOS':navigation.find(item => item.path === pathname)?.title ?? 'Today';
  const [regularSidebar, setRegularSidebar] = useState(false);
  const [draftSidebar, setDraftSidebar] = useState(true);
  const collapsed = pathname === '/drafting' ? draftSidebar : regularSidebar;
  const setCollapsed = pathname === '/drafting' ? setDraftSidebar : setRegularSidebar;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 700px)');
    const sync = () => { setNarrow(media.matches); setMobileOpen(false); };
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  const navToggle = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLElement>(null);
  const returnFocus = useRef(false);
  const closeNavigation = () => { returnFocus.current = true; setMobileOpen(false); };
  useEffect(() => {
    if (!mobileOpen) {
      if (returnFocus.current) navToggle.current?.focus();
      returnFocus.current = false;
      return;
    }
    sidebar.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus();
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') closeNavigation();
    }
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [mobileOpen]);
  const [dark, setDark] = useState(false);
  const [searchRequest, setSearchRequest] = useState<GlobalSearchRequest | null>(null);
  const clearSearchRequest = useCallback(() => setSearchRequest(null), []);
  const searchInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (event.shiftKey || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k' ||
          document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      searchInput.current?.select();
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [proposal,setProposal]=useState<{firm:string;title:string;actor:string}|null>(null);
  useEffect(()=>setProposal(null),[firm?.id,userId,role]);
  const [assistant,setAssistant]=useState(false);
  function quickAsk(){
    setSearch('');setMobileOpen(false);
    if(askPage) document.querySelector<HTMLTextAreaElement>('.ask-shell textarea')?.focus();
    else setAssistant(true);
  }
  useEffect(()=>{
    function shortcut(event:KeyboardEvent){
      if(!firm || pathname==='/sample'||event.repeat||!(event.ctrlKey||event.metaKey)||!event.shiftKey||event.key.toLowerCase()!=='k'||document.querySelector('[aria-modal="true"]'))return;
      event.preventDefault();
      setSearch('');setMobileOpen(false);
      if(pathname==='/ask')document.querySelector<HTMLTextAreaElement>('.ask-shell textarea')?.focus();
      else setAssistant(true);
    }
    window.addEventListener('keydown',shortcut);
    return ()=>window.removeEventListener('keydown',shortcut);
  },[firm,pathname]);
  const [notifications, setNotifications] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => {
      const mode = localStorage.getItem('legalos-theme') ?? 'system';
      setDark(mode === 'dark' || (mode === 'system' && media.matches));
    };
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  useEffect(() => { document.documentElement.classList.toggle('dark', dark); }, [dark]);
  useEffect(() => { const syncTheme = (event: Event) => { const value = (event as CustomEvent<{ dark?: boolean }>).detail?.dark; if (typeof value === 'boolean') setDark(value); }; window.addEventListener('legalos-theme-change', syncTheme); return () => window.removeEventListener('legalos-theme-change', syncTheme); }, []);
  useEffect(() => { setMobileOpen(false); setSearch(''); setNotifications(false);setAssistant(false); }, [pathname]);
  useEffect(() => { const timeout = window.setTimeout(() => setDebouncedSearch(search.trim()), 250); return () => window.clearTimeout(timeout); }, [search]);
  const toggleTheme = () => { const theme = dark ? 'light' : 'dark'; const value = theme === 'dark'; setDark(value); localStorage.setItem('legalos-theme', theme); window.dispatchEvent(new CustomEvent('legalos-theme-change', { detail: { dark: value, source: 'workspace' } })); savePersonalPreferencesMutation.mutate({ ...(personalPreferencesQuery.data ?? defaultWorkspacePreferences), theme }); };
  const toggleSidebar = () => { if (narrow) setMobileOpen(value => !value); else setCollapsed(value => !value); };
  const query = search.trim().toLowerCase();
  const settledQuery = debouncedSearch.toLowerCase();
  const getPersonalPreferences = useServerFn(getUserPreferences);
  const savePersonalPreferences = useServerFn(saveUserPreferences);
  const savePersonalPreferencesMutation = useMutation({
    mutationFn: (value: WorkspacePreferences) => savePersonalPreferences({ data: value }),
    onSuccess: (_result, value) => {
      queryClient.setQueryData(['user-preferences', userId], value);
    },
    onError: () => toast.error('Your theme change could not be synced to your account.'),
  });
  const personalPreferencesQuery = useQuery({
    queryKey: ['user-preferences', userId],
    queryFn: () => getPersonalPreferences(),
    enabled: !!userId,
    staleTime: 60_000,
  });
  useEffect(() => {
    const preferences = personalPreferencesQuery.data;
    if (!preferences) return;
    try {
      localStorage.setItem(`legalos-preferences:${userId}`, JSON.stringify(preferences));
      localStorage.setItem('legalos-theme', preferences.theme);
    } catch { /* The account preference remains available from the server. */ }
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const darkMode = preferences.theme === 'dark' || (preferences.theme === 'system' && media.matches);
    setDark(darkMode);
    document.documentElement.dataset['accent'] = preferences.accent;
    document.documentElement.dataset['paletteMode'] = preferences.paletteMode ?? 'colour';
    document.documentElement.style.setProperty('--palette-intensity', `${preferences.accentIntensity ?? 55}%`);
    const selectedCustomTheme = preferences.customThemes?.find(theme => theme.id === preferences.customThemeId);
    if (preferences.accent === 'custom' && selectedCustomTheme) document.documentElement.style.setProperty('--custom-theme-color', selectedCustomTheme.color);
    else document.documentElement.style.removeProperty('--custom-theme-color');
    document.documentElement.dataset['density'] = preferences.density;
    document.documentElement.classList.toggle('reduce-motion', preferences.reducedMotion);
    document.documentElement.classList.toggle('high-contrast', preferences.highContrast);
  }, [personalPreferencesQuery.data, userId]);
  const getSearchResults = useServerFn(searchFirmWorkspace);
  const getDashboard = useServerFn(getFirmDashboard);
  const liveSearch = useQuery({
    queryKey: ['firm', firm?.id, 'global-search',userId,role, settledQuery],
    queryFn: () => getSearchResults({ data: { firmId: firm?.id ?? '', query: debouncedSearch } }),
    enabled: pathname !== '/sample' && !!firm?.id && settledQuery.length >= 2 && settledQuery.length<=100,
    staleTime: 0, gcTime: 0,
  });
  const results = pathname === "/sample" ? [...clients.map(row => ({ name: row.name, id: row.id, path: '/clients' as const })), ...matters.map(row => ({ name: row.name, id: row.id, path: '/matters' as const }))].filter(row => `${row.name} ${row.id}`.toLowerCase().includes(query)).slice(0, 5) : [];
  const zone = useMemo(() => {
    if (personalPreferencesQuery.data) return scheduleZone(personalPreferencesQuery.data.timezone);
    try {
      return scheduleZone(JSON.parse(localStorage.getItem(`legalos-preferences:${userId}`) ?? '{}').timezone);
    } catch {
      return scheduleZone(null);
    }
  }, [personalPreferencesQuery.data, userId]);
  const dashboardQuery = useQuery({
    queryKey: ['firm', firm?.id, 'dashboard', zone],
    queryFn: () => getDashboard({ data: { firmId: firm?.id ?? '', zone } }),
    enabled: pathname !== '/sample' && !!firm?.id && !personalPreferencesQuery.isLoading,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  const dashboard = dashboardQuery.data;
  const overdueNotificationTasks = (dashboard?.tasks ?? []).filter(task => !task.completed && !!task.due_at && new Date(task.due_at).getTime() < Date.now()).slice(0, 5);
  const newEnquiryNotifications = (dashboard?.enquiries ?? []).filter(enquiry => enquiry.status === 'new').slice(0, 5);
  const pastCourtDateNotifications = dashboard?.pastCourtDates ?? [];
  const alerts = personalPreferencesQuery.data?.notifications ?? defaultWorkspacePreferences.notifications;
  const notificationCount = attentionCount(dashboard?.counts,alerts);
  const loadDocumentActivity = useServerFn(getDocumentActivity);
  const activity = useQuery({
    queryKey:['firm',firm?.id,'document-activity',userId],
    enabled: notifications && alerts.documents && !!firm?.id && pathname!=='/sample',
    queryFn:()=>loadDocumentActivity({data:{firmId:firm?.id??''}}),
    staleTime:30_000,
  });

  const openSearchDestination = (result: { id: string; kind: string; title: string; destination: SearchDestination }) => {
    if(result.destination==='drafting'){ setSearch(''); void navigate({to:'/drafting',search:{matter:result.id}});return; }
    setSearchRequest(result);
    setSearch('');
    if (result.destination === 'clients') void navigate({ to: '/clients' });
    else if (result.destination === 'matters') void navigate({ to: '/matters' });
    else if (result.destination === 'documents') void navigate({ to: '/documents' });
    else if (result.destination === 'tasks') void navigate({ to: '/tasks' });
    else void navigate({ to: '/communications' });
  };
  if (userId && personalPreferencesQuery.isLoading) return <p role="status">Loading workspace preferences…</p>;
  return <ScheduleZoneContext.Provider value={zone}><div className={`workspace ${collapsed && !narrow ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
    {mobileOpen && <div className="mobile-backdrop" onClick={closeNavigation} aria-hidden="true"/>}
    <aside className="firm-sidebar" id="firm-navigation" ref={sidebar} inert={narrow && !mobileOpen}
      onClick={event => { if ((event.target as Element).closest('a')) setMobileOpen(false); }} aria-label="Main navigation">
      {mobileOpen && <Button variant="ghost" size="icon" className="nav-dismiss" aria-label="Close navigation" onClick={closeNavigation}><X/></Button>}
      <Link to="/" className="firm-brand"><span className="brand-symbol">L</span><div className="brand-copy"><div className="brand-name">LegalOS<span className="attention">.</span></div></div></Link>
      <SidebarFirm />
      <div className="nav-caption">WORKSPACE</div>
      <nav className="sidebar-nav">{firm && pathname!=='/sample' && <Link to="/ask" title="Ask LegalOS" aria-current={askPage?'page':undefined} className={askPage?'nav-link active':'nav-link'}><Sparkles/><span className="nav-title">Ask LegalOS</span></Link>}{navigation.filter(item => item.group === 'main' && (item.path !== '/drafting' || role === 'owner' || role === 'solicitor')).map(item => <Link key={item.path} to={item.path} title={item.title} aria-current={pathname === item.path ? 'page' : undefined} className={`nav-link ${pathname === item.path ? 'active' : ''}`}><item.icon/><span className="nav-title">{item.title}</span></Link>)}</nav>
      <div className="nav-caption mt-6">MANAGEMENT</div><nav className="sidebar-nav">{navigation.filter(item => item.group === 'management').map(item => <Link key={item.path} to={item.path} title={item.title} aria-current={pathname === item.path ? 'page' : undefined} className={`nav-link ${pathname === item.path ? 'active' : ''}`}><item.icon/><span className="nav-title">{item.title}</span></Link>)}</nav>
      {showSamplePages && <><div className="nav-caption mt-6">SAMPLE DATA ONLY</div><nav className="sidebar-nav">{navigation.filter(item => item.group === 'preview').map(item => <Link key={item.path} to={item.path} title={item.title} aria-current={pathname === item.path ? 'page' : undefined} className={`nav-link ${pathname === item.path ? 'active' : ''}`}><item.icon/><span className="nav-title">{item.title}</span></Link>)}</nav></>}
      <div className="sidebar-bottom"><div className="user-profile"><div className="avatar" aria-hidden="true">{(profile?.full_name || profile?.email || "Account").trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() ?? "").join("") || "A"}</div><div className="profile-copy"><div className="text-xs">{profile?.full_name || "Account"}</div><small><Button variant="ghost" size="sm" onClick={signOut}>Sign out</Button></small></div></div></div>
    </aside>
    <div className="main-workspace" inert={mobileOpen}><header className="utility-header"><Button variant="ghost" size="icon" title={narrow ? 'Open navigation' : collapsed ? 'Expand sidebar' : 'Collapse sidebar'} ref={navToggle} aria-label="Toggle navigation" aria-controls="firm-navigation" aria-expanded={narrow ? mobileOpen : !collapsed} onClick={toggleSidebar}>{collapsed ? <PanelLeftOpen size={16}/> : <PanelLeftClose size={16}/>}</Button><div className="breadcrumb">Workspace<ChevronRight size={10}/><span>{current}</span></div><label className="global-search"><Search size={15}/><input ref={searchInput} aria-keyshortcuts="Control+k Meta+k" onKeyDown={event => { if (event.key === "Escape") { setSearch(""); event.currentTarget.blur(); } }} aria-label="Search LegalOS" placeholder="Search LegalOS…" value={search} onChange={event => setSearch(event.target.value)}/>{!search && <kbd>Ctrl / ⌘ K</kbd>}{search && <Button variant="ghost" size="icon" aria-label="Clear search" onClick={() => setSearch('')}><X/></Button>}</label>{firm&&pathname!=='/sample'&&<button type="button" title="Quick ask (Ctrl / ⌘ Shift K)" aria-keyshortcuts="Control+Shift+K Meta+Shift+K" aria-label="Quick ask" className="ask-trigger" onClick={quickAsk}><Sparkles size={16}/><span>Ask</span></button>}<QuickAdd key={JSON.stringify([firm?.id,userId,role])} taskDraft={proposal&&proposal.firm===firm?.id&&proposal.actor===userId?proposal.title:''} dismissDraft={()=>setProposal(null)}/><span className="utility-divider"/><span className="sample-label">{pathname === "/sample" ? "SAMPLE WORKSPACE" : "FIRM WORKSPACE"}</span><Button variant="ghost" size="icon" title={dark ? 'Switch to light theme' : 'Switch to dark theme'} aria-label="Toggle theme" onClick={toggleTheme}>{dark ? <Sun size={16}/> : <Moon size={16}/>}</Button><Button variant="ghost" size="icon" aria-label={notificationCount ? 'Notifications, items require attention' : 'Notifications'} title="Notifications" className="notification-trigger" onClick={() => setNotifications(true)}><Bell size={16}/>{notificationCount > 0 && <span className="notification-badge">{notificationCount > 99 ? '99+' : notificationCount}</span>}</Button></header>
      {query && <div className="search-results">
        <div className="eyebrow">{pathname === '/sample' ? 'Sample workspace results' : 'Firm-wide search'}</div>
        {firm && pathname!=="/sample" && query.length>=2 && <RecordDiscovery includeEvidence={role==='owner'||role==='solicitor'} key={JSON.stringify([firm.id,userId,role,search])} firmId={firm.id} question={search.trim()} open={openSearchDestination}/>}
        {pathname === '/sample' ? <>
          {results.map(row => <Link key={row.id} to={row.path}>{row.name}<div className="table-subtext mono">{row.id}</div></Link>)}
          {results.length === 0 && <p>No clients or matters match “{search}”.</p>}
        </> : query.length < 2 ? <p>Type at least two characters to search this firm.</p> : query.length>100 ? <p>Use up to 100 characters for quick matches or 500 for expanded search.</p> : query !== settledQuery ? <p role="status">Preparing search…</p> : liveSearch.isPending ? <p role="status">Searching clients, matters, documents and tasks…</p> : liveSearch.error ? <p role="alert">{liveSearch.error.message}</p> : liveSearch.data?.length ? liveSearch.data.map(row => <button type="button" className="search-result" key={`${row.kind}-${row.id}`} onClick={() => openSearchDestination(row)}><strong>{row.title}</strong><small>{row.kind} · {row.detail}</small><span>Open {row.kind.toLowerCase()}</span></button>) : <p>No firm records match “{search}”.</p>}
      </div>}
      <main className={askPage?"page-content assistant-main":"page-content"}><GlobalSearchContext.Provider value={{ request: searchRequest, clearRequest: clearSearchRequest, openRecord: openSearchDestination }}>{children}    {(assistant||askPage) && firm && pathname!=='/sample' && <AssistantSurface page={askPage} firm={firm.name} close={()=>setAssistant(false)} expand={()=>void navigate({to:'/ask'})}><FirmAssistant page={askPage} key={JSON.stringify([firm.id,userId,role])} firmId={firm.id} legal={role==='owner'||role==='solicitor'} zone={zone} updated={dashboardQuery.dataUpdatedAt} dailyScope={dashboardQuery.error?undefined:dashboard} counts={dashboard&&!dashboardQuery.error?{...dashboard.counts,courtDatesAvailable:dashboard.courtDatesAvailable}:undefined} reviewTask={title=>{if(userId){setProposal({firm:firm.id,title,actor:userId});setAssistant(false)}}} open={result=>{setAssistant(false);openSearchDestination(result)}}/></AssistantSurface>}</GlobalSearchContext.Provider><footer className="footer"><span>{firm?.name ?? "LegalOS"} <span className="mx-2">/</span> LegalOS</span><span>{pathname === "/sample" ? "All figures in AUD · Sample data" : "LegalOS"}</span></footer></main>
    </div>

    {notifications && <Modal title="Notifications & attention" onClose={() => setNotifications(false)}>
      <div className="notice-band">Live firm attention items · Email, push notifications and automated reminders are not connected.</div>
      {pathname === '/sample' ? <p className="notification-empty">Live attention items are available in a connected firm workspace.</p> : dashboardQuery.isPending ? <p role="status">Loading firm attention items…</p> : dashboardQuery.error ? <div className="notice-band" role="alert">{dashboardQuery.error.message}</div> : dashboard && <div className="notification-centre">
        {alerts.court && <section>
          <div className="notification-section-heading"><h3>Past dates · outcome needed <span>{dashboard.counts.unresolvedCourtDates}</span></h3><Link to="/calendar" onClick={() => setNotifications(false)}>Review calendar</Link></div>
          {!dashboard.courtDatesAvailable ? <p className="notification-empty">Scheduled-date attention is unavailable until the matter-events migration is installed.</p> : pastCourtDateNotifications.length ? <>{pastCourtDateNotifications.map(event => <Link to="/calendar" className="notification-item" key={event.id} onClick={() => setNotifications(false)}><div><strong>{event.title}</strong><small>{event.matter_reference ? event.matter_reference + ' · ' : ''}{event.matter_title ?? 'Matter'}{event.court ? ' · ' + event.court : ''}</small></div><time>{new Date(event.starts_at).toLocaleDateString('en-AU', { timeZone: zone, day: '2-digit', month: 'short' })}</time></Link>)}{dashboard.counts.unresolvedCourtDates > pastCourtDateNotifications.length && <p className="notification-empty">Showing the oldest {pastCourtDateNotifications.length} unresolved dates of {dashboard.counts.unresolvedCourtDates}. Review the calendar for the complete queue.</p>}</> : <p className="notification-empty">No past dates are waiting for an outcome.</p>}
        </section>}
        {alerts.tasks && <section>
          <div className="notification-section-heading"><h3>Overdue tasks <span>{dashboard.counts.overdueTasks}</span></h3><Link to="/tasks" onClick={() => setNotifications(false)}>View task queue</Link></div>
          {overdueNotificationTasks.length ? <>
            {overdueNotificationTasks.map(task => <Link to="/tasks" className="notification-item" key={task.id} onClick={() => setNotifications(false)}><div><strong>{task.title}</strong><small>{task.matter_reference ? task.matter_reference + ' · ' : ''}{task.matter_title ?? 'General firm task'} · {task.assignee_name ?? 'Unassigned'}</small></div><time>{task.due_at ? new Date(task.due_at).toLocaleDateString('en-AU', { timeZone: zone, day: '2-digit', month: 'short' }) : ''}</time></Link>)}
            {dashboard.counts.overdueTasks > overdueNotificationTasks.length && <p className="notification-empty">Showing {overdueNotificationTasks.length} recent items of {dashboard.counts.overdueTasks} overdue tasks. Open the task queue to review the full list.</p>}
          </> : <p className="notification-empty">{dashboard.counts.overdueTasks ? 'There are overdue tasks outside the recent preview. Open the task queue to review them.' : 'No overdue tasks.'}</p>}
        </section>}
        {alerts.enquiries && <section>
          <div className="notification-section-heading"><h3>Enquiries needing follow-up <span>{dashboard.counts.staleEnquiries}</span></h3><Link to="/clients" onClick={() => setNotifications(false)}>Review enquiries</Link></div>
          <p className="notification-empty">{dashboard.counts.staleEnquiries ? `${dashboard.counts.staleEnquiries} enquiries have remained in new or contacted status for more than 48 hours.` : 'No enquiries are waiting for follow-up.'}</p>
        </section>}
        {alerts.billing && dashboard.counts.canViewBilling && <section>
          <div className="notification-section-heading"><h3>Invoices past due <span>{dashboard.counts.overdueInvoices}</span></h3><Link to="/payments" onClick={() => setNotifications(false)}>View payments</Link></div>
          <p className="notification-empty">{dashboard.counts.overdueInvoices ? dashboard.counts.overdueInvoices + ' unpaid invoices are past their due date.' : 'No invoices are past due.'}</p>
        </section>}
        {alerts.enquiries && <section>
          <div className="notification-section-heading"><h3>New enquiries <span>{dashboard.counts.newEnquiries}</span></h3><Link to="/clients" onClick={() => setNotifications(false)}>View clients & enquiries</Link></div>
          {newEnquiryNotifications.length ? <>
            {newEnquiryNotifications.map(enquiry => <Link to="/clients" className="notification-item" key={enquiry.id} onClick={() => setNotifications(false)}><div><strong>{enquiry.name}</strong><small>{enquiry.practice_area || 'Practice area not set'} · Received {new Date(enquiry.created_at).toLocaleDateString('en-AU', { timeZone: zone, day: '2-digit', month: 'short' })}</small></div></Link>)}
            {dashboard.counts.newEnquiries > newEnquiryNotifications.length && <p className="notification-empty">Showing the latest {newEnquiryNotifications.length} of {dashboard.counts.newEnquiries} new enquiries.</p>}
          </> : <p className="notification-empty">No new enquiries in the recent activity preview.</p>}
        </section>}
        {alerts.documents && <section>
          <div className="notification-section-heading"><h3>Documents added · Last 24 hours</h3><Link to="/documents" onClick={()=>setNotifications(false)}>Open documents</Link></div>
          <p className="notification-empty">{activity.isPending?'Checking uploads…':activity.isError?'Document activity unavailable.':activity.data+' new documents visible to you.'}</p>
        </section>}
        {!Object.values(alerts).some(Boolean) ? <p className="notification-empty">You’ve turned off all in-app notifications.</p> : notificationCount === 0 && (!alerts.enquiries || dashboard.counts.staleEnquiries===0) && <p className="notification-empty">No outstanding alerts in enabled categories.</p>}
        <Link className="text-sm underline" to="/settings" search={{panel:'personal'}} hash="preferences-Notifications" onClick={()=>setNotifications(false)}>Manage notification preferences</Link>
      </div>}
    </Modal>}
  </div></ScheduleZoneContext.Provider>;
}
