import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, ArrowRight, Info, CalendarDays, Video, MapPin, Star, Plug, ShieldCheck, Bell, Plus, Send, Check, LockKeyhole } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { appointments, correspondence, documents, invoices, matters } from '@/lib/legalos/data';
import { integrations } from '@/lib/legalos/integrations';
import { Metric, Modal, PageHeading, SectionHeading, Status } from './primitives';
import { Directory } from './directory';
import { useFirm } from './firm-context';
import { getFirmAnalytics } from '@/lib/legalos/firm.functions';
import { formatAnalyticsCurrencyTotals, formatAnalyticsDuration, getAnalyticsDateRange, type AnalyticsMonthlyPoint, type AnalyticsPeriod } from '@/lib/legalos/analytics-utils';

export function ClientsPage() { return <Directory kind="clients"/>; }
export function MattersPage() { return <Directory kind="matters"/>; }
export function DocumentsPage() { return <Directory kind="documents"/>; }
export function PaymentsPage() { return <Directory kind="payments"/>; }

export function CalendarPage() {
  const [view,setView] = useState('Week');
  const [week,setWeek] = useState(0);
  const [selected,setSelected] = useState<(typeof appointments)[number] | null>(null);
  const [staff,setStaff] = useState('All staff');
  const base = new Date(Date.UTC(2026,11,7+week*7));
  const dates = Array.from({ length: 5 },(_,i) => new Date(base.getTime()+i*86400000));
  const events = appointments.filter(item => staff === 'All staff' || staff === item.staff);
  return <><PageHeading eyebrow="SAMPLE SCHEDULE" title="Calendar"  ><Button variant="outline" size="sm" onClick={() => { setWeek(0); setView('Day'); }}><CalendarDays/>Today</Button></PageHeading><div className="filter-bar"><Button variant="ghost" size="icon" aria-label="Previous week" onClick={() => setWeek(value => value-1)}><ArrowLeft/></Button><span className="mono">{dates[0]?.toLocaleDateString('en-AU',{day:'numeric',month:'short',timeZone:'UTC'})} – {dates[4]?.toLocaleDateString('en-AU',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})}</span><Button variant="ghost" size="icon" aria-label="Next week" onClick={() => setWeek(value => value+1)}><ArrowRight/></Button><select className="select-field" aria-label="Calendar view" value={view} onChange={event => setView(event.target.value)}><option>Week</option><option>Day</option><option>Agenda</option></select><select className="select-field" aria-label="Calendar staff" value={staff} onChange={event => setStaff(event.target.value)}><option>All staff</option><option>Sarah Mitchell</option><option>James Chen</option><option>Alex Morgan</option></select></div>{view === 'Week' ? <div className="table-wrap"><div className="calendar-grid">{dates.map((date,index) => <section className="calendar-day" key={date.toISOString()}><div className="calendar-day-header">{date.toLocaleDateString('en-AU',{weekday:'long',timeZone:'UTC'})}<strong className={index === 4 && week === 0 ? 'attention' : ''}>{date.getUTCDate()}</strong></div>{week === 0 && index === 4 && events.map(item => <Button key={item.time} variant="ghost" className="calendar-event h-auto block w-[calc(100%-20px)] whitespace-normal" onClick={() => setSelected(item)}><time className="mono">{item.time} – {item.end}</time><h3>{item.name}</h3><p>{item.client}<br/>{item.staff}</p></Button>)}</section>)}</div></div> : <><SectionHeading title={view === 'Day' ? 'Friday, 11 December' : 'Upcoming appointments'}/>{week === 0 ? events.map(item => <Button variant="ghost" key={item.time} className="appointment w-full h-auto justify-start rounded-none text-left" onClick={() => setSelected(item)}><time>{item.time}</time><div><h3>{item.name}</h3><p>{item.client} · {item.staff}</p><div className="appointment-meta">{item.mode === 'Video call' ? <Video size={12}/> : <MapPin size={12}/>} {item.mode} · Reminder pending</div></div></Button>) : <div className="empty-state"><h2>No sample appointments this week</h2></div>}</>}<div className="notice-band mt-7"><Info/>Calendar connections, reminders and live staff availability are not connected.</div>{selected && <Modal title={selected.name} onClose={() => setSelected(null)}><dl className="detail-list"><div><dt>Client</dt><dd>{selected.client}</dd></div><div><dt>Time</dt><dd className="mono">11 Dec 2026 · {selected.time}–{selected.end}</dd></div><div><dt>Solicitor</dt><dd>{selected.staff}</dd></div><div><dt>Location</dt><dd>{selected.mode}</dd></div><div><dt>Reminder</dt><dd><Status value="Pending connection"/></dd></div></dl></Modal>}</>;
}
export function CommunicationsPage() {
  const [active,setActive] = useState(0);
  const item = correspondence[active];
  return <><PageHeading eyebrow="SAMPLE COMMUNICATIONS" title="Communications"  ><Button variant="outline" size="sm" asChild><Link to="/integrations"><Plug/>Email connections</Link></Button></PageHeading><div className="notice-band"><Info/>Sample correspondence. Gmail and Microsoft Outlook are not connected; no email can be sent or received.</div><div className="section-tabs"><Button variant="ghost" className="selected">Sample inbox <span className="mono attention">3</span></Button></div><div className="inbox"><div className="inbox-list">{correspondence.map((message,index) => <Button variant="ghost" key={message.name} className={`inbox-message ${active === index ? 'selected' : ''}`} onClick={() => setActive(index)}><div><div className="eyebrow">{message.time}</div><h3 className="mt-2">{message.name}</h3><p>{message.subject}</p><p className="mono">{message.matter}</p></div></Button>)}</div>{item && <article className="message-body"><div className="eyebrow">SAMPLE CORRESPONDENCE · {item.matter}</div><h2>{item.subject}</h2><div className="flex items-center gap-3"><div className="avatar">{item.initials}</div><div><strong className="font-medium">{item.name}</strong><div className="table-subtext">To: Sarah Mitchell · Frontline Lawyers</div></div></div><p>Hi Sarah,</p><p>{item.excerpt}</p><p>Kind regards,<br/>{item.name}</p><div className="notice-band mt-8"><Send/>Reply will become available when your firm’s email account is connected.</div></article>}</div></>;
}
export function IntegrationsPage() {
  const [category,setCategory] = useState('All categories');
  const [selected,setSelected] = useState<(typeof integrations)[number] | null>(null);
  const visible = integrations.filter(item => category === 'All categories' || item.category === category);
  return <><PageHeading eyebrow="CONNECTIONS" title="Integrations"  /><div className="notice-band"><Plug/>No services are connected. The directory below shows planned connections, not working integrations.</div><div className="filter-bar"><select aria-label="Integration category" className="select-field" value={category} onChange={event => setCategory(event.target.value)}><option>All categories</option>{Array.from(new Set(integrations.map(item => item.category))).map(value => <option key={value}>{value}</option>)}</select><span className="result-count">{visible.length} planned connections</span></div><div className="integration-grid mb-8">{visible.map(item => <article key={item.name} className="integration-item"><div className="flex justify-between"><div className="integration-mark">{item.mark}</div><span className="eyebrow">{item.category}</span></div><h2>{item.name}</h2><p>{item.description}</p><div className="integration-bottom"><Status value={item.status}/><Button variant="ghost" size="sm" onClick={() => setSelected(item)}>Details<ArrowRight/></Button></div></article>)}</div>{selected && <Modal title={selected.name} onClose={() => setSelected(null)}><Status value="Planned · Not connected"/><p className="sample-note">{selected.description}</p><p className="sample-note">This connection is not available in the initial foundation. A future connection will use secure authorisation for each firm’s own account. No credentials have been added and no information is being synced.</p></Modal>}</>;
}
function AnalyticsMetric({ label, value, note, warning = false }: { label: string; value: string; note: string; warning?: boolean }) {
  return <div className="stat"><div className="stat-label">{label}</div><div className="stat-number">{value}</div><div className="stat-comparison"><span className={warning ? 'attention' : ''}>{note}</span></div></div>;
}

function AnalyticsTrendChart({ monthly }: { monthly: AnalyticsMonthlyPoint[] }) {
  if (!monthly.length) return <div className="empty-state"><h2>No trend data yet</h2><p>New activity will appear here as the firm uses LegalOS.</p></div>;
  const maxValue = Math.max(1, ...monthly.flatMap(row => [row.newClients, row.newMatters, row.newEnquiries]));
  const width = 760;
  const height = 240;
  const left = 42;
  const right = 18;
  const top = 18;
  const bottom = 42;
  const x = (index: number) => monthly.length === 1 ? (width - left - right) / 2 + left : left + index * (width - left - right) / (monthly.length - 1);
  const y = (value: number) => top + (maxValue - value) * (height - top - bottom) / maxValue;
  const points = (key: 'newClients' | 'newMatters' | 'newEnquiries') => monthly.map((row, index) => `${x(index)},${y(row[key])}`).join(' ');
  const monthLabel = (value: string) => {
    const date = new Date(`${value}-01T12:00:00`);
    return date.toLocaleDateString('en-AU', { month: 'short', year: '2-digit' });
  };
  return <>
    <svg className="revenue-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Monthly new client, matter and enquiry trends">
      {[0, 0.25, 0.5, 0.75, 1].map(fraction => {
        const yPos = top + fraction * (height - top - bottom);
        return <g key={fraction}><line x1={left} y1={yPos} x2={width - right} y2={yPos} className="chart-grid"/><text x="4" y={yPos + 3}>{Math.round(maxValue * (1 - fraction))}</text></g>;
      })}
      <polyline points={points('newClients')} fill="none" className="chart-main" strokeWidth="3"/>
      <polyline points={points('newMatters')} fill="none" className="chart-previous" strokeWidth="2"/>
      <polyline points={points('newEnquiries')} fill="none" className="analytics-enquiries-line" strokeWidth="2"/>
      {monthly.map((row, index) => <g key={row.month}><circle cx={x(index)} cy={y(row.newClients)} r="3" className="analytics-clients-point"/><text x={x(index)} y={height - 12} textAnchor="middle">{monthLabel(row.month)}</text></g>)}
    </svg>
    <div className="chart-legend"><span><i className="legend-line"/>New clients</span><span><i className="legend-line previous"/>New matters</span><span><i className="legend-line analytics-enquiries-legend"/>New enquiries</span></div>
  </>;
}

export function AnalyticsPage() {
  const { firm, role } = useFirm();
  const analytics = useServerFn(getFirmAnalytics);
  const [period, setPeriod] = useState<AnalyticsPeriod>('6 months');
  const range = useMemo(() => getAnalyticsDateRange(period), [period]);
  const query = useQuery({
    queryKey: ['firm', firm?.id, 'analytics', range.from, range.to],
    queryFn: () => analytics({ data: { firmId: firm!.id, from: range.from, to: range.to } }),
    enabled: !!firm?.id && role !== 'staff',
    staleTime: 60_000,
  });
  const data = query.data;
  const overview = data?.overview;
  const outstanding = overview?.outstandingByCurrency.map(row => ({ currency: row.currency, amountCents: row.amountCents })) ?? [];
  const overdue = overview?.outstandingByCurrency.map(row => ({ currency: row.currency, amountCents: row.overdueCents })) ?? [];
  const totalActive = data?.practiceAreas.reduce((sum, row) => sum + row.count, 0) ?? 0;
  const maxPracticeArea = Math.max(1, ...(data?.practiceAreas.map(row => row.count) ?? [0]));
  const maxPipeline = Math.max(1, ...(data?.pipeline.map(row => row.count) ?? [0]));

  return <>
    <PageHeading eyebrow="PRACTICE INSIGHTS" title="Analytics">
      <select className="select-field" aria-label="Analytics period" value={period} onChange={event => setPeriod(event.target.value as AnalyticsPeriod)}>
        <option value="30 days">30 days</option><option value="90 days">90 days</option><option value="6 months">6 months</option><option value="12 months">12 months</option><option value="This year">This year</option>
      </select>
    </PageHeading>
    <div className="sample-note mb-4">Live firm reporting · {range.from} to {range.to} · Monetary values remain separated by currency; no foreign-exchange conversion is applied.</div>
    {!firm ? <div className="notice-band">Select an active firm to view analytics.</div> : role === 'staff' ? <div className="notice-band"><ShieldCheck/>Firm analytics are available to owners and solicitors.</div>
      : query.isPending ? <p role="status" className="billing-loading">Loading live firm analytics…</p>
      : query.error ? <div className="notice-band" role="alert">{query.error.message}</div>
      : data && overview ? <>
        <div className="stats-row">
          <AnalyticsMetric label="Enquiries" value={String(overview.enquiries)} note="Created in selected period"/>
          <AnalyticsMetric label="New clients" value={String(overview.newClients)} note="Created in selected period"/>
          <AnalyticsMetric label="New matters" value={String(overview.newMatters)} note="Created in selected period"/>
          <AnalyticsMetric label="Enquiry conversion" value={`${overview.conversionRate.toFixed(1)}%`} note={`${overview.convertedEnquiries} of ${overview.enquiries} enquiries now in won stages`}/>
        </div>
        <div className="stats-row mt-4">
          <AnalyticsMetric label="Collected" value={formatAnalyticsCurrencyTotals(overview.collectedByCurrency)} note="Payments received in selected period"/>
          <AnalyticsMetric label="Outstanding" value={formatAnalyticsCurrencyTotals(outstanding)} note={`${outstanding.reduce((sum, row) => sum + (overview.outstandingByCurrency.find(item => item.currency === row.currency)?.invoiceCount ?? 0), 0)} unpaid invoices`}/>
          <AnalyticsMetric label="Overdue" value={formatAnalyticsCurrencyTotals(overdue)} note={`${overview.outstandingByCurrency.reduce((sum, row) => sum + row.overdueInvoiceCount, 0)} overdue invoices`} warning={overview.overdueTasks > 0}/>
          <AnalyticsMetric label="Active matters" value={String(overview.activeMatters)} note="Accessible open matters"/>
        </div>
        <div className="report-columns mt-8">
          <section><SectionHeading title="Practice growth" subtitle="New clients, matters and enquiries by month"/><AnalyticsTrendChart monthly={data.monthly}/></section>
          <section><SectionHeading title="Matter mix" subtitle={`${totalActive} active matters by practice area`}/>
            {data.practiceAreas.length ? data.practiceAreas.map(row => <div className="practice-bar" key={row.name}><span>{row.name}</span><div className="bar-track"><div className="bar-fill" style={{ width: `${(row.count / maxPracticeArea) * 100}%` }}/></div><span className="mono">{row.count}</span></div>) : <p className="sample-note">No active matters in this reporting scope.</p>}
          </section>
        </div>
        <div className="report-columns mt-8">
          <section><SectionHeading title="Enquiry pipeline" subtitle="Current enquiries by configured stage"/>
            {data.pipeline.length ? data.pipeline.map(row => <div className="practice-bar" key={row.name}><span>{row.name}</span><div className="bar-track"><div className="bar-fill" style={{ width: `${(row.count / maxPipeline) * 100}%` }}/></div><span className="mono">{row.count}</span></div>) : <p className="sample-note">No enquiry pipeline stages are configured.</p>}
          </section>
          <section><SectionHeading title="Operational workload" subtitle="Current matter and task visibility"/>
            <div className="stats-row"><AnalyticsMetric label="Open tasks" value={String(overview.openTasks)} note="Across accessible matters"/><AnalyticsMetric label="Overdue tasks" value={String(overview.overdueTasks)} note="Requires attention" warning={overview.overdueTasks > 0}/><AnalyticsMetric label="Completed tasks" value={String(overview.completedTasks)} note="In selected period"/><AnalyticsMetric label="Closed matters" value={String(overview.closedMatters)} note="Current total"/><AnalyticsMetric label="Billable time" value={formatAnalyticsDuration(overview.billableMinutes)} note={`${formatAnalyticsDuration(overview.nonBillableMinutes)} non-billable`}/></div>
          </section>
        </div>
        <div className="report-columns mt-8">
          <section><SectionHeading title="Monthly activity" subtitle="Firm activity and collections by currency"/>
            <div className="table-wrap"><table className="data-table"><thead><tr><th>Month</th><th>Clients</th><th>Matters</th><th>Enquiries</th><th>Billable time</th><th>Collections</th></tr></thead><tbody>{data.monthly.map(row => <tr key={row.month}><td className="mono">{row.month}</td><td>{row.newClients}</td><td>{row.newMatters}</td><td>{row.newEnquiries}</td><td>{formatAnalyticsDuration(row.billableMinutes)}</td><td>{formatAnalyticsCurrencyTotals(row.collectedByCurrency)}</td></tr>)}</tbody></table></div>
          </section>
          <section><SectionHeading title="Client communication" subtitle={`${overview.communications} activity records in selected period`}/>
            {overview.communicationsByChannel.length ? overview.communicationsByChannel.map(row => <div className="practice-bar" key={row.channel}><span className="capitalize">{row.channel.replaceAll('_', ' ')}</span><div className="bar-track"><div className="bar-fill" style={{ width: `${(row.count / Math.max(1, ...overview.communicationsByChannel.map(item => item.count))) * 100}%` }}/></div><span className="mono">{row.count}</span></div>) : <p className="sample-note">No communication activity in this reporting period.</p>}
        </section>
        </div>
        <p className="sample-note mb-7">Reports use firm records visible under your matter permissions. Time is classified as billable or non-billable; billable time is not necessarily invoiced or paid.</p>
      </> : <div className="empty-state"><h2>No analytics data available</h2><p>Live reports will appear as your firm records are created.</p></div>}
  </>;
}
export function ReputationPage() {
  const [tab,setTab] = useState('Reviews');
  return <><PageHeading eyebrow="CLIENT EXPERIENCE" title="Reputation & Reviews"  ><Button variant="outline" size="sm" asChild><Link to="/integrations"><Plug/>Connection details</Link></Button></PageHeading><div className="stats-row"><Metric label="Average rating" value="4.9 / 5" change="Excellent" note="sample rating" icon={<Star/>}/><Metric label="Total reviews" value="32" change="4 new" note="this month"/><Metric label="Review requests" value="12" change="8 delivered" note="sample activity"/><Metric label="Response rate" value="66.7%" change="8.2%" note="vs. last month"/></div><div className="notice-band"><Info/>Google Business Profile is not connected. Reviews and requests below are sample records only.</div><div className="section-tabs">{['Reviews','Review requests'].map(value => <Button variant="ghost" key={value} className={tab === value ? 'selected' : ''} onClick={() => setTab(value)}>{value}</Button>)}</div>{tab === 'Reviews' ? [{ name:'Emma Thompson', date:'08 Dec 2026', text:'Professional, approachable and clear at every step. Thank you for making the process so straightforward.' },{ name:'Daniel Wilson',date:'03 Dec 2026',text:'A thoughtful team who took the time to explain everything. I felt well supported throughout.' }].map(item => <article className="py-6 border-b border-border" key={item.name}><div className="flex justify-between"><h3 className="font-medium">{item.name}</h3><span className="eyebrow">{item.date} · SAMPLE</span></div><div className="flex gap-1 text-primary mt-3">{[1,2,3,4,5].map(value => <Star size={12} key={value}/>)}</div><p className="mt-3 text-muted-foreground leading-7 max-w-2xl">{item.text}</p></article>) : <div className="table-wrap"><table className="data-table"><thead><tr><th>Client</th><th>Matter</th><th>Requested</th><th>Status</th></tr></thead><tbody>{['Emma Thompson','Daniel Wilson','Northside Collective'].map((name,index) => <tr key={name}><td>{name}</td><td>Completed matter</td><td className="mono">0{8-index} Dec 2026</td><td><Status value={index === 0 ? 'Completed' : 'Pending'}/></td></tr>)}</tbody></table></div>}<p className="sample-note mb-7">Review requests cannot be sent until a real connection and messaging service are added.</p></>;
}
export function PortalPage() {
  const [tab,setTab] = useState('Matter updates');
  const [preview,setPreview] = useState(true);
  return <><PageHeading eyebrow="CLIENT EXPERIENCE" title="Client Portal"  ><Button variant="outline" size="sm" onClick={() => setPreview(value => !value)}>{preview ? 'Close preview' : 'Open preview'}</Button></PageHeading><div className="notice-band"><LockKeyhole/>Client access is not enabled. This is a visual preview, not a client login or secure document portal.</div>{preview ? <><div className="portal-banner"><div className="brand-symbol">F</div><div><h2>Frontline Lawyers</h2><p className="table-subtext">Client workspace · Sample preview</p></div></div><PageHeading eyebrow="SAMPLE CLIENT PORTAL" title="Welcome, Olivia"  /><div className="section-tabs">{['Matter updates','Documents','Appointments','Invoices','Messages'].map(value => <Button key={value} variant="ghost" className={tab === value ? 'selected' : ''} onClick={() => setTab(value)}>{value}</Button>)}</div>{tab === 'Matter updates' ? <><SectionHeading title="Property settlement" subtitle="MAT-2026-042 · Sarah Mitchell"/><Status value="In progress"/>{[{ title:'Draft settlement ready for review',date:'10 December 2026',text:'Your solicitor is reviewing the updated property settlement draft.' },{ title:'Documents received',date:'08 December 2026',text:'The requested identification and financial documents have been received.' },{ title:'Matter opened',date:'01 December 2026',text:'Your matter has been assigned to Sarah Mitchell.' }].map(item => <div key={item.title} className="task-item py-6"><Check size={14} className="text-success mt-1"/><div><h3>{item.title}</h3><p>{item.date}</p><p>{item.text}</p></div></div>)}</> : tab === 'Documents' ? documents.slice(0,1).map(item => <div className="task-item" key={item.id}><div><h3>{item.name}</h3><p>File access not enabled</p></div><Status value={item.status}/></div>) : tab === 'Appointments' ? <div className="appointment"><time>10:30</time><div><h3>Property settlement review</h3><p>11 December 2026 · Video call · Sarah Mitchell</p></div></div> : tab === 'Invoices' ? <div className="task-item"><div><h3>INV-2026-128</h3><p>Property settlement</p></div><span className="mono ml-auto">$4,250.00</span><Status value="Overdue"/></div> : <><SectionHeading title="Your solicitor" subtitle="Sarah Mitchell · Principal solicitor"/><p className="sample-note">Secure messaging is not enabled in this foundation.</p></>}</> : <div className="empty-state"><LockKeyhole className="mx-auto"/><h2>Client portal preview</h2><p>Client access is not yet enabled.</p></div>}<div className="mb-8"/></>;
}
export function SettingsPage() {
  const [tab,setTab] = useState('Firm profile');
  const [firm,setFirm] = useState('Frontline Lawyers');
  const [email,setEmail] = useState('');
  const [notifications,setNotifications] = useState({ appointments:true, invoices:true, matters:true });
  const [notice,setNotice] = useState(false);
  return <><PageHeading eyebrow="SAMPLE SETTINGS" title="Settings"  /><div className="section-tabs">{['Firm profile','Branding','Staff & roles','Notifications','Preferences','Security'].map(value => <Button variant="ghost" key={value} className={tab === value ? 'selected' : ''} onClick={() => { setTab(value); setNotice(false); }}>{value}</Button>)}</div><section className="settings-section">{tab === 'Firm profile' ? <><SectionHeading title="Firm profile"/><label className="settings-line"><div><h3>Firm name</h3><p>The name displayed across your workspace.</p></div><input aria-label="Firm name" className="field" value={firm} onChange={event => setFirm(event.target.value)}/></label><label className="settings-line"><div><h3>Contact email</h3><p>Your firm’s primary contact address.</p></div><input type="email" aria-label="Firm contact email" className="field" placeholder="Firm email address" value={email} onChange={event => setEmail(event.target.value)}/></label><div className="settings-line"><div><h3>Region</h3><p>Currency and date conventions for your practice.</p></div><span>Australia · AUD · DD/MM/YYYY</span></div><Button className="mt-6" size="sm" onClick={() => setNotice(true)}>Review changes</Button>{notice && <p className="sample-note">Preview values updated. Firm settings are not saved until your database is connected.</p>}</> : tab === 'Branding' ? <><SectionHeading title="Firm branding"/><div className="settings-line"><div><h3>Firm identity</h3><p>Client-facing brand preview.</p></div><div className="flex gap-3 items-center"><div className="brand-symbol">F</div><span className="font-serif text-2xl">Frontline Lawyers</span></div></div><p className="sample-note">Logo uploads and custom portal branding will be added after secure file storage is connected.</p></> : tab === 'Staff & roles' ? <><SectionHeading title="Staff accounts"/><div className="table-wrap"><table className="data-table"><thead><tr><th>Name</th><th>Position</th><th>Membership</th></tr></thead><tbody>{[['Sarah Mitchell','Principal solicitor'],['James Chen','Solicitor'],['Alex Morgan','Solicitor']].map(([name,role]) => <tr key={name}><td>{name}</td><td>{role}</td><td><Status value="Sample member"/></td></tr>)}</tbody></table></div><p className="sample-note">Roles and firm access will be enforced before real staff or client information is added.</p></> : tab === 'Notifications' ? <><SectionHeading title="Notification preferences"/>{(['appointments','invoices','matters'] as const).map(key => <label className="settings-line" key={key}><div><h3 className="capitalize">{key}</h3><p>{key === 'appointments' ? 'Upcoming consultations and appointment reminders.' : key === 'invoices' ? 'Outstanding and overdue invoice updates.' : 'Important dates and matter activity.'}</p></div><input type="checkbox" aria-label={`${key} notifications`} checked={notifications[key]} onChange={event => setNotifications(value => ({ ...value,[key]:event.target.checked }))}/></label>)}</> : tab === 'Preferences' ? <><SectionHeading title="Application preferences"/><div className="settings-line"><div><h3>Appearance</h3><p>Light and dark themes are available in the top bar.</p></div><span className="eyebrow">IVORY / CHARCOAL</span></div><div className="settings-line"><div><h3>Time zone</h3><p>Australian practice scheduling.</p></div><select aria-label="Practice time zone" className="select-field"><option>Australia / Sydney</option><option>Australia / Melbourne</option><option>Australia / Brisbane</option><option>Australia / Perth</option></select></div></> : <><SectionHeading title="Security"/>{[['Staff authentication','Not connected'],['Multi-factor authentication','Not enabled'],['Firm data isolation','Requires database connection'],['Audit history','Planned']].map(([name,status]) => <div className="settings-line" key={name}><div className="flex gap-3 items-center"><ShieldCheck size={16}/><h3>{name}</h3></div><Status value={status ?? 'Planned'}/></div>)}</>}<div className="notice-band mt-7"><Info/>Settings are a visual foundation. No account, permission or security changes are being applied.</div></section></>;
}
