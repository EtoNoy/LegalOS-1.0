import { useScheduleZone } from './schedule-zone';
import { dateKeyAt } from '@/lib/legalos/scheduling';
import { evaluateRequirementTiming } from '@/lib/legalos/temporal-awareness';
import { Printer, AlertTriangle, CalendarDays } from 'lucide-react';
import { Button } from '@/components/ui/button';

type Matter = { title: string; reference: string | null; court: string | null; charges: string | null; bail_status: string; legal_aid_status: string; legal_aid_reference: string | null; responsible_user_id: string | null };
type Task = { id: string; title: string; due_at: string | null; completed: boolean; assignee_id: string | null };
type Member = { user_id: string; full_name: string | null; email: string | null };
type CourtEvent = { id: string; title: string; kind: string; starts_at: string; court: string | null; location: string | null; status: string };
type Disclosure = { id: string; title: string; source: string; status: string; due_on: string | null; document_id: string | null };
type Evidence = { id: string; title: string; exhibit_reference: string | null; evidence_type: string; document_id: string | null };
type Document = { id: string; name: string };
type MatterParty = { id: string; name: string; role: string; notes: string | null };
type Availability = { disclosure: boolean; evidence: boolean; custody: boolean; parties: boolean };


export function MatterPreparation({ matter, events, tasks, disclosures, evidence, parties, documents, members, availability, onNavigate, checkedAt, partial, refreshing, refresh }: {
  checkedAt: string; partial: string[]; refreshing: boolean; refresh: () => void;
  matter: Matter; events: CourtEvent[]; tasks: Task[]; disclosures: Disclosure[]; evidence: Evidence[]; parties: MatterParty[]; documents: Document[]; members: Member[]; availability: Availability; onNavigate: (tab: 'overview' | 'dates' | 'people' | 'disclosure' | 'evidence' | 'tasks') => void;
}) {
  const zone = useScheduleZone();
  const today = dateKeyAt(checkedAt, zone);
  const displayDate = (value: string) => new Date(value).toLocaleString('en-AU', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' });
  const nextCourt = events.find(event => event.status === 'scheduled' && event.starts_at);
  const openTasks = tasks.filter(task => !task.completed);
  const taskTiming = (task: Task) => evaluateRequirementTiming({
    applicability: 'applicable',
    activation: 'active',
    progress: task.completed ? 'completed' : 'not_started',
    dueAt: task.due_at,
  }, { now: new Date(checkedAt) });
  const overdueTasks = openTasks.filter(task => taskTiming(task).state === 'overdue');
  const outstanding = disclosures.filter(item => ['requested','part_received'].includes(item.status));
  const overdueDisclosure = outstanding.filter(item => item.due_on && item.due_on < today);
  const unfiledEvidence = evidence.filter(item => !item.document_id);
  const documentName = (id: string) => documents.find(doc => doc.id === id)?.name ?? 'Linked document';
  const memberName = (id: string | null) => { const member = id ? members.find(item => item.user_id === id) : undefined; return member?.full_name || member?.email || (id ? 'Firm member' : 'Unassigned'); };
  return <section className="profile-section matter-preparation-section">
    <div className="section-heading"><div><h2>Court preparation</h2><p>A working view of recorded matter information and outstanding preparation activity. It does not assess legal merits or replace solicitor review.</p></div><Button size="sm" variant="outline" disabled={refreshing} onClick={refresh}>{refreshing ? 'Checking…' : 'Refresh'}</Button><Button size="sm" variant="outline" disabled={refreshing} onClick={() => window.print()}><Printer size={14}/> Print snapshot</Button></div>
    <p className="text-sm">Checked {displayDate(checkedAt)} · {zone}</p>
    {partial.length > 0 && <p className="my-3 border border-current p-3 text-sm" role="alert">
      Partial snapshot. Some records are outside this view ({partial.join(', ')}). Counts and lists cover loaded records only. Review the full registers before relying on this snapshot.
    </p>}
    {(!availability.disclosure || !availability.evidence || !availability.custody || !availability.parties) && <div role="status" className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm">Some matter registers are not available yet because their database migrations have not been applied. The existing matter workspace remains available; apply the pending register migrations before relying on those sections.</div>}
    <div className="stats-row">
      <div className="stat"><div className="stat-label">Open tasks</div><div className="stat-number">{openTasks.length}</div></div>
      <div className="stat"><div className="stat-label">Overdue tasks</div><div className="stat-number">{overdueTasks.length}</div></div>
      <div className="stat"><div className="stat-label">Outstanding disclosure</div><div className="stat-number">{availability.disclosure ? outstanding.length : "—"}</div></div>
    </div>
    <div className="grid grid-cols-1 gap-4 mt-4 lg:grid-cols-2">
      <article className="matter-invoice-card"><div className="flex items-center justify-between gap-2"><h3 className="font-semibold flex items-center gap-2"><CalendarDays size={16}/> Next court event</h3><Button size="sm" variant="outline" className="preparation-action" onClick={() => onNavigate('dates')}>Open dates</Button></div>{nextCourt ? <><strong className="block mt-2">{nextCourt.title}</strong><p className="muted-copy">{displayDate(nextCourt.starts_at)}</p><p className="muted-copy">{[nextCourt.court || matter.court,nextCourt.location,nextCourt.kind.replaceAll('_',' ')].filter(Boolean).join(' · ')}</p></> : <p className="muted-copy mt-2">No future court event recorded.</p>}</article>
      <article className="matter-invoice-card"><div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Case details</h3><Button size="sm" variant="outline" className="preparation-action" onClick={() => onNavigate('overview')}>Review details</Button></div><dl className="grid grid-cols-2 gap-3 mt-2 text-sm"><div><dt className="muted-copy">Reference</dt><dd>{matter.reference || 'Not recorded'}</dd></div><div><dt className="muted-copy">Responsible solicitor</dt><dd>{memberName(matter.responsible_user_id)}</dd></div><div><dt className="muted-copy">Court</dt><dd>{matter.court || 'Not recorded'}</dd></div><div><dt className="muted-copy">Bail</dt><dd>{matter.bail_status === 'n/a' ? 'Not recorded' : matter.bail_status}</dd></div><div><dt className="muted-copy">Legal aid</dt><dd>{matter.legal_aid_status}{matter.legal_aid_reference ? ' · '+matter.legal_aid_reference : ''}</dd></div></dl><p className="muted-copy mt-3 whitespace-pre-wrap">{matter.charges || 'Charges / allegations not recorded.'}</p></article>
    </div>
    <article className="matter-invoice-card mt-4">
      <div className="flex justify-between gap-3"><h3 className="font-semibold">Matter information</h3></div>
      <p className="muted-copy mt-2 text-sm">Information recorded so far. Details not yet recorded are not automatically overdue or missing; their relevance depends on the matter and its stage.</p>
      <dl className="grid grid-cols-2 gap-3 mt-3 text-sm">
        <div><dt className="muted-copy">Matter reference</dt><dd>{matter.reference || 'Not yet recorded'}</dd></div>
        <div><dt className="muted-copy">Responsible solicitor</dt><dd>{memberName(matter.responsible_user_id)}</dd></div>
        <div><dt className="muted-copy">Court / registry</dt><dd>{matter.court || 'Not yet recorded'}</dd></div>
        <div><dt className="muted-copy">Bail position</dt><dd>{matter.bail_status === 'n/a' ? 'Not yet recorded' : matter.bail_status}</dd></div>
        <div><dt className="muted-copy">Legal aid</dt><dd>{matter.legal_aid_status === 'none' ? 'None recorded' : matter.legal_aid_status}{matter.legal_aid_reference ? ' · '+matter.legal_aid_reference : ''}</dd></div>
      </dl>
      <p className="muted-copy mt-3 whitespace-pre-wrap">{matter.charges || 'Charges / allegations not yet recorded.'}</p>
    </article>
    <div className="grid grid-cols-1 gap-4 mt-4 lg:grid-cols-2">
      <article className="matter-invoice-card"><div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Disclosure requiring attention</h3><Button size="sm" variant="outline" className="preparation-action" onClick={() => onNavigate('disclosure')}>Open register</Button></div>{!availability.disclosure ? <p className="muted-copy mt-2">Disclosure register unavailable until its database migration is applied.</p> : outstanding.length ? <ul className="mt-3 space-y-3">{outstanding.map(item => <li key={item.id} className="text-sm"><strong>{item.title}</strong><p className={item.due_on && item.due_on < today ? 'text-destructive' : 'muted-copy'}>{item.source} · {item.status.replaceAll('_',' ')}{item.due_on ? ' · Due '+item.due_on : ' · No due date'}{item.due_on && item.due_on < today ? ' · OVERDUE' : ''}</p>{item.document_id && <p className="muted-copy">{documentName(item.document_id)}</p>}</li>)}</ul> : <p className="muted-copy mt-2">{partial.includes('disclosure') ? 'Outstanding requests may be outside this snapshot.' : 'No outstanding disclosure requests.'}</p>}{overdueDisclosure.length > 0 && <p className="text-sm text-destructive mt-3"><AlertTriangle size={14} className="inline"/> {overdueDisclosure.length} overdue.</p>}</article>
      <article className="matter-invoice-card"><div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Evidence register</h3><Button size="sm" variant="outline" className="preparation-action" onClick={() => onNavigate('evidence')}>Open register</Button></div>{!availability.evidence ? <p className="muted-copy mt-2">Evidence register unavailable until its database migration is applied.</p> : evidence.length ? <ul className="mt-3 space-y-2">{evidence.map(item => <li key={item.id} className="text-sm"><strong>{item.exhibit_reference ? item.exhibit_reference+' · ' : ''}{item.title}</strong><p className="muted-copy">{item.evidence_type.replaceAll('_',' ')} · {item.document_id ? documentName(item.document_id) : 'No Document Centre file linked'}</p></li>)}</ul> : <p className="muted-copy mt-2">No evidence registered.</p>}{unfiledEvidence.length > 0 && <p className="text-sm mt-3"><AlertTriangle size={14} className="inline"/> {unfiledEvidence.length} item(s) lack a linked file.</p>}</article>
    </div>
    <article className="matter-invoice-card mt-4"><div className="flex items-center justify-between gap-2"><h3 className="font-semibold">People involved</h3><Button size="sm" variant="outline" className="preparation-action" onClick={() => onNavigate('people')}>Manage people</Button></div>{!availability.parties ? <p className="muted-copy mt-2">People register unavailable until its database migration is applied.</p> : parties.length ? <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">{parties.map(person => <li key={person.id} className="text-sm"><strong>{person.name}</strong><p className="muted-copy">{person.role.replaceAll('_',' ')}{person.notes ? ' · '+person.notes : ''}</p></li>)}</ul> : <p className="muted-copy mt-2">No additional people are recorded for this matter.</p>}</article>
    <article className="matter-invoice-card mt-4"><div className="flex items-center justify-between gap-2"><h3 className="font-semibold">Outstanding work</h3><Button size="sm" variant="outline" className="preparation-action" onClick={() => onNavigate('tasks')}>Open tasks</Button></div>{openTasks.length ? <ul className="mt-3 space-y-2">{openTasks.map(task => <li key={task.id} className="text-sm"><strong>{task.title}</strong><p className={taskTiming(task).state === 'overdue' ? 'text-destructive' : 'muted-copy'}>{task.due_at ? 'Due '+displayDate(task.due_at) : 'No due date'}{taskTiming(task).state === 'overdue' ? ' · OVERDUE' : ''} · {memberName(task.assignee_id)}</p></li>)}</ul> : <p className="muted-copy mt-2">{partial.includes('tasks') ? 'Open tasks may be outside this snapshot.' : 'No open tasks.'}</p>}</article>
    <p className="sample-note mt-4">Verify all dates, disclosure status, evidence links and substantive case information against original sources before relying on this snapshot.</p>
  </section>;
}
