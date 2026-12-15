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
  const { firm, role } = useFirm();
  const loadDashboard = useServerFn(getFirmDashboard);
  const firmId = firm?.id ?? '';
  const dashboard = useQuery({
    queryKey: ['firm', firmId, 'dashboard'],
    queryFn: () => loadDashboard({ data: { firmId } }),
    enabled: !!firmId,
  });

  if (!firm) return <FirmOnboarding />;

  const counts = dashboard.data?.counts;
  const money = (cents: number) => new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' }).format(cents / 100);
  const stats = [
    { label: 'Due today', value: counts?.dueToday ?? '—', note: `${counts?.dueNext7Days ?? 0} more in the next 7 days`, icon: ListTodo, to: '/tasks' as const, warning: false },
    { label: 'Overdue tasks', value: counts?.overdueTasks ?? '—', note: `${counts?.openTasks ?? 0} open in total`, icon: CircleAlert, to: '/tasks' as const, warning: !!counts?.overdueTasks },
    { label: 'Open enquiries', value: counts?.enquiries ?? '—', note: counts?.staleEnquiries ? `${counts.staleEnquiries} waiting 48h+` : `${counts?.newEnquiries ?? 0} new`, icon: UserRoundPlus, to: '/clients' as const, warning: !!counts?.staleEnquiries },
    { label: 'Matters with no open task', value: counts?.mattersWithoutNextAction ?? '—', note: `${counts?.matters ?? 0} matters in total`, icon: BriefcaseBusiness, to: '/matters' as const, warning: !!counts?.mattersWithoutNextAction },
    ...(counts?.canViewBilling ? [
      { label: 'Outstanding fees', value: money(counts.outstandingCents), note: `${counts.outstandingInvoices} unpaid invoices`, icon: CreditCard, to: '/payments' as const, warning: false },
      { label: 'Overdue fees', value: money(counts.overdueCents), note: `${counts.overdueInvoices} past due`, icon: CircleAlert, to: '/payments' as const, warning: counts.overdueInvoices > 0 },
    ] : []),
  ];

  return <>
    <PageHeading title="Today" subtitle={`${firm.name} · ${new Date().toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`} />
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
          <SectionHeading title="Due and upcoming" to="/tasks" />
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
        {!!dashboard.data?.mattersWithoutNextAction?.length && <section className="matter-section">
          <SectionHeading title="Matters with no open task" to="/matters" />
          <div className="task-list">
            {dashboard.data.mattersWithoutNextAction.map(matter => <article className="task-item" key={matter.id}>
              <div className="min-w-0 flex-1">
                <h3>{matter.title}</h3>
                <p>{matter.reference ? `${matter.reference} · ` : ''}{matter.client_name || 'No client linked'}</p>
              </div>
              <Status value={matter.status.replaceAll('_', ' ').replace(/^\w/, letter => letter.toUpperCase())} />
            </article>)}
          </div>
          {counts && counts.mattersWithoutNextAction > dashboard.data.mattersWithoutNextAction.length && <p className="muted-copy mt-2">Showing {dashboard.data.mattersWithoutNextAction.length} of {counts.mattersWithoutNextAction}, oldest first.</p>}
        </section>}
      </div>

    </>}
    {role === 'owner' && <LiveRecords kind="audit_events" title="Audit events" />}
  </>;
}
