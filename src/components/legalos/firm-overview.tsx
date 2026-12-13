import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowRight, BriefcaseBusiness, CircleAlert, CreditCard, ListTodo, Users, UserRoundPlus } from 'lucide-react';
import { getFirmDashboard } from '@/lib/legalos/firm.functions';
import { useFirm } from './firm-context';
import { FirmOnboarding } from './firm-settings';
import { PageHeading, SectionHeading, Status } from './primitives';
import { LiveRecords } from './live-records';

function dueLabel(value: string | null) {
  if (!value) return 'No due date';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'No due date';
  return date.toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' });
}

export function FirmOverview() {
  const { firm, role, profile } = useFirm();
  const loadDashboard = useServerFn(getFirmDashboard);
  const firmId = firm?.id ?? '';
  const dashboard = useQuery({
    queryKey: ['firm', firmId, 'dashboard'],
    queryFn: () => loadDashboard({ data: { firmId } }),
    enabled: !!firmId,
  });

  if (!firm) return <FirmOnboarding />;

  const counts = dashboard.data?.counts;
  const stats = [
    { label: 'Clients', value: counts?.clients ?? '—', note: 'Firm records', icon: Users, to: '/clients' as const, warning: false },
    { label: 'Matters', value: counts?.matters ?? '—', note: 'Firm records', icon: BriefcaseBusiness, to: '/matters' as const, warning: false },
    { label: 'Open enquiries', value: counts?.enquiries ?? '—', note: 'Awaiting next step', icon: UserRoundPlus, to: '/clients' as const, warning: false },
    { label: 'Open tasks', value: counts?.openTasks ?? '—', note: 'Across the firm', icon: ListTodo, to: '/tasks' as const, warning: false },
    { label: 'Overdue tasks', value: counts?.overdueTasks ?? '—', note: counts?.overdueTasks ? 'Require attention' : 'No overdue tasks', icon: CircleAlert, to: '/tasks' as const, warning: !!counts?.overdueTasks },
    ...(counts?.canViewBilling ? [{ label: 'Partially paid invoices', value: counts.outstandingInvoices, note: counts.overdueInvoices ? `${counts.overdueInvoices} past due` : 'Awaiting full payment', icon: CreditCard, to: '/payments' as const, warning: counts.overdueInvoices > 0 }] : []),
  ];

  return <>
    <PageHeading title={firm.name} subtitle={`Welcome, ${profile?.full_name || 'colleague'}. Here is your firm's current workload.`} />
    <div className="notice-band">{role === 'owner' ? 'Firm Owner' : role === 'solicitor' ? 'Solicitor' : 'Staff'} · Active membership · Live firm data</div>
    {dashboard.isPending ? <p role="status">Loading your firm overview…</p> : dashboard.error ? <p role="alert">{dashboard.error.message}</p> : <>
      <div className="stats-row firm-overview-stats">
        {stats.map(({ label, value, note, icon: Icon, to, warning }) => <Link className={warning ? 'stat stat-warning' : 'stat'} to={to} key={label}>
          <div className="stat-label">{label}<Icon /></div>
          <div className="stat-number">{value}</div>
          <div className="stat-comparison"><span>{note}</span></div>
        </Link>)}
      </div>
      <div className="dashboard-secondary">
        <section className="matter-section">
          <SectionHeading title="Upcoming task deadlines" to="/tasks" />
          {dashboard.data?.tasks.length ? <div className="task-list">
            {dashboard.data.tasks.map(task => {
              const overdue = !!task.due_at && new Date(task.due_at).getTime() < Date.now();
              return <article className="task-item" key={task.id}>
                <div className="min-w-0 flex-1">
                  <h3>{task.title}</h3>
                  <p>{task.matter_reference ? `${task.matter_reference} · ` : ''}{task.matter_title || 'General firm task'} · {task.assignee_name || (task.assignee_id ? 'Assigned member' : 'Unassigned')}</p>
                  <small className={overdue ? 'text-destructive font-medium' : 'muted-copy'}>{task.due_at ? dueLabel(task.due_at) : 'No due date'}{overdue ? ' · Overdue' : ''}</small>
                </div>
                <Status value={overdue ? 'Overdue' : 'Open'} />
              </article>;
            })}
          </div> : <p className="muted-copy">No open tasks have been recorded.</p>}
          <Link className="inline-flex items-center gap-2 mt-4 text-sm" to="/tasks">Open task workspace <ArrowRight size={14}/></Link>
        </section>
        <section className="tasks-section">
          <SectionHeading title="Enquiries to follow up" to="/clients" />
          {dashboard.data?.enquiries.length ? <div className="task-list">
            {dashboard.data.enquiries.map(enquiry => <article className="task-item" key={enquiry.id}>
              <div className="min-w-0 flex-1">
                <h3>{enquiry.name}</h3>
                <p>{enquiry.practice_area || 'Practice area not specified'} · {new Date(enquiry.created_at).toLocaleDateString('en-AU')}</p>
                <small className="flex flex-wrap gap-3 mt-2 text-muted-foreground">{enquiry.email && <a className="hover:underline" href={`mailto:${enquiry.email}`}>{enquiry.email}</a>}{enquiry.phone && <a className="hover:underline" href={`tel:${enquiry.phone.replace(/[^+\d]/g, '')}`}>{enquiry.phone}</a>}</small>
              </div>
              <Status value={enquiry.status.replaceAll('_', ' ')} />
            </article>)}
          </div> : <p className="muted-copy">No enquiries are currently awaiting follow-up.</p>}
          <Link className="inline-flex items-center gap-2 mt-4 text-sm" to="/clients">Open clients & CRM <ArrowRight size={14}/></Link>
        </section>
      </div>

    </>}
    <SectionHeading title="Practice workspace" />
    <div className="firm-links"><Link to="/clients">Clients & CRM</Link><Link to="/matters">Matters</Link><Link to="/tasks">Tasks & follow-ups</Link><Link to="/documents">Documents</Link><Link to="/settings">Firm settings</Link><Link to="/sample">Sample workspace</Link></div>
    {role === 'owner' && <LiveRecords kind="audit_events" title="Audit events" />}
  </>;
}
