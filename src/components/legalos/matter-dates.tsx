import { useScheduleZone } from './schedule-zone';
import { deadlineInstant, wallInput } from '@/lib/legalos/scheduling';
import { useState, type FormEvent } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CalendarPlus, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Modal } from './primitives';
import { useFirm } from './firm-context';
import { adjournMatterEvent, createMatterEvent, deleteMatterEvent, getMatterDates, updateMatterDefenceDetails, updateMatterEvent } from '@/lib/legalos/events.functions';
import {
  BAIL_LABELS, BAIL_STATUSES, DISCLOSURE_LABELS, DISCLOSURE_STATUSES, EVENT_KINDS, EVENT_KIND_LABELS, LEGAL_AID_LABELS, LEGAL_AID_STATUSES,
  eventUrgency, formatEventWhen, isActiveEvent, isValidEventInterval, type EventKind,
} from '@/lib/legalos/event-utils';

type Draft = { kind: EventKind; title: string; startsAt: string; endsAt: string; court: string; location: string; notes: string };
const emptyDraft = (court = ''): Draft => ({ kind: 'mention', title: '', startsAt: '', endsAt: '', court, location: '', notes: '' });
export function useInvalidateDates(matterId?: string) {
  const queryClient = useQueryClient();
  const { firm } = useFirm();
  const firmId = firm?.id ?? '';
  return () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['crm', firmId, 'client'] }),
    matterId ? queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'matter-dates', matterId] }) : Promise.resolve(),
    queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'events'] }),
    queryClient.invalidateQueries({ queryKey: ['firm', firmId, 'matters-without-date'] }),
  ]);
}

export function MatterDates({ matterId }: { matterId: string }) {
  const [addOpen, setAddOpen] = useState(false);
  const zone = useScheduleZone(addOpen);
  const { firm, role } = useFirm();
  const firmId = firm?.id ?? '';
  const canManage = role === 'owner' || role === 'solicitor';
  const invalidate = useInvalidateDates(matterId);
  const loadDates = useServerFn(getMatterDates);
  const createEvent = useServerFn(createMatterEvent);
  const adjournEvent = useServerFn(adjournMatterEvent);
  const updateEvent = useServerFn(updateMatterEvent);
  const removeEvent = useServerFn(deleteMatterEvent);
  const saveDetails = useServerFn(updateMatterDefenceDetails);
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const [adjournedId, setAdjournedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [details, setDetails] = useState({ court: '', charges: '', bailStatus: 'n/a', legalAidStatus: 'none', legalAidReference: '', disclosureStatus: 'not_requested' });
  const [outcomeFor, setOutcomeFor] = useState<{ id: string; status: 'completed' | 'vacated'; outcome: string } | null>(null);

  const query = useInfiniteQuery({
    queryKey: ['firm', firmId, 'matter-dates', matterId],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => loadDates({ data: { firmId, matterId, offset: pageParam, limit: 100 } }),
    getNextPageParam: lastPage => lastPage.offset + lastPage.events.length < lastPage.total ? lastPage.offset + lastPage.events.length : undefined,
    enabled: !!firmId,
  });
  const fail = (error: Error) => toast.error(error.message);

  const create = useMutation({
    mutationFn: async () => {
      const previous = events.find(event => event.id === editingId);
      const startsAt = new Date(deadlineInstant(draft.startsAt, zone, previous?.starts_at));
      if (Number.isNaN(startsAt.getTime())) throw new Error('Enter the date and time.');
      const endsAt = draft.endsAt ? new Date(deadlineInstant(draft.endsAt, zone, previous?.ends_at)) : null;
      if (endsAt && Number.isNaN(endsAt.getTime())) throw new Error('Enter a valid end date and time.');
      if (!isValidEventInterval(startsAt.toISOString(), endsAt?.toISOString() ?? null)) throw new Error('The end time must be later than the start time.');
      const eventData = { firmId, kind: draft.kind, title: draft.title.trim() || EVENT_KIND_LABELS[draft.kind], startsAt: startsAt.toISOString(), endsAt: endsAt?.toISOString() ?? null, court: draft.court, location: draft.location, notes: draft.notes };
      if (editingId) return updateEvent({ data: { ...eventData, id: editingId } });
      if (adjournedId) return adjournEvent({ data: { ...eventData, id: adjournedId } });
      return createEvent({ data: { ...eventData, matterId } });
    },
    onSuccess: async () => { toast.success(editingId ? 'Date updated.' : adjournedId ? 'Adjourned and new date added.' : 'Date added.'); setAddOpen(false); setAdjournedId(null); setEditingId(null); setDraft(emptyDraft()); await invalidate(); },
    onError: fail,
  });
  const update = useMutation({
    mutationFn: (input: { id: string; status?: 'scheduled' | 'completed' | 'vacated' | 'adjourned'; outcome?: string }) => updateEvent({ data: { firmId, ...input } }),
    onSuccess: async () => { setOutcomeFor(null); await invalidate(); },
    onError: fail,
  });
  const remove = useMutation({ mutationFn: (id: string) => removeEvent({ data: { firmId, id } }), onSuccess: async () => { toast.success('Date deleted.'); await invalidate(); }, onError: fail });
  const saveDefence = useMutation({
    mutationFn: () => saveDetails({ data: { firmId, matterId, court: details.court, charges: details.charges, bailStatus: details.bailStatus as (typeof BAIL_STATUSES)[number], legalAidStatus: details.legalAidStatus as (typeof LEGAL_AID_STATUSES)[number], legalAidReference: details.legalAidReference, disclosureStatus: details.disclosureStatus as (typeof DISCLOSURE_STATUSES)[number] } }),
    onSuccess: async () => { toast.success('Matter details saved.'); setDetailsOpen(false); await invalidate(); },
    onError: fail,
  });

  if (query.isPending) return <div className="notice-band" role="status">Loading dates…</div>;
  if (query.error || !query.data?.pages.length) return <div className="notice-band" role="alert">{query.error?.message ?? 'Dates unavailable.'}</div>;

  const events = query.data.pages.flatMap(page => page.events).sort((a, b) => a.starts_at.localeCompare(b.starts_at) || a.id.localeCompare(b.id));
  const matter = query.data.pages[0]!.matter;
  const totalEvents = query.data.pages[0]!.total;
  const now = new Date();
  const open = events.filter(event => isActiveEvent(event));
  const history = events.filter(event => !isActiveEvent(event));
  const openDraft = (seed?: Partial<Draft>, adjourned?: string) => { setDraft({ ...emptyDraft(matter.court ?? ''), ...seed }); setAdjournedId(adjourned ?? null); setEditingId(null); setAddOpen(true); };
  const openEdit = (event: (typeof events)[number]) => { setDraft({ kind: event.kind as EventKind, title: event.title, startsAt: wallInput(event.starts_at, zone), endsAt: wallInput(event.ends_at, zone), court: event.court ?? '', location: event.location ?? '', notes: event.notes ?? '' }); setEditingId(event.id); setAdjournedId(null); setAddOpen(true); };
  const startEditDetails = () => { setDetails({ court: matter.court ?? '', charges: matter.charges ?? '', bailStatus: matter.bail_status, legalAidStatus: matter.legal_aid_status, legalAidReference: matter.legal_aid_reference ?? '', disclosureStatus: matter.disclosure_status }); setDetailsOpen(true); };
  const submitDraft = (event: FormEvent) => { event.preventDefault(); create.mutate(); };
  const label = (map: Record<string, string>, key: string) => map[key] ?? key;

  return <section className="profile-section matter-dates-section">
    <div className="section-heading"><div><h2>Dates</h2><p>Court dates and deadlines for this matter. Every date here also appears on the Today screen and the calendar. Showing {events.length} of {totalEvents} records.</p></div><div className="heading-actions"><Button size="sm" onClick={() => openDraft()}><CalendarPlus size={14}/> Add date</Button></div></div>

    <div className="matter-focus-summary">
      <div><span>COURT</span><strong>{matter.court || 'Not set'}</strong></div>
      <div><span>BAIL</span><strong>{label(BAIL_LABELS, matter.bail_status)}</strong></div>
      <div><span>LEGAL AID</span><strong>{label(LEGAL_AID_LABELS, matter.legal_aid_status)}{matter.legal_aid_reference ? ` · ${matter.legal_aid_reference}` : ''}</strong></div>
      <div><span>DISCLOSURE</span><strong>{label(DISCLOSURE_LABELS, matter.disclosure_status)}</strong></div>
    </div>
    {matter.charges && <p className="muted-copy mt-3"><strong>Charges:</strong> {matter.charges}</p>}
    {canManage && <Button size="sm" variant="outline" className="mt-3" onClick={startEditDetails}><Pencil size={13}/> Edit court details</Button>}

    {open.length === 0 && <div className="notice-band mt-4" role="alert">This matter has no upcoming date. Add the next court date or a review date so it cannot be forgotten.</div>}
    <div className="task-list mt-4">
      {open.map(event => {
        const urgency = eventUrgency(event.starts_at, now);
        const overdue = urgency === 'past' && event.status === 'scheduled';
        return <article className="task-item" key={event.id}>
          <div className="min-w-0 flex-1">
            <h3>{event.title} <small className="muted-copy">· {EVENT_KIND_LABELS[event.kind as EventKind] ?? event.kind}</small></h3>
            <p>{[event.court, event.location].filter(Boolean).join(' · ') || 'Location not set'}</p>
            <small className={urgency === 'urgent' || overdue ? 'text-destructive font-medium' : 'muted-copy'}>{formatEventWhen(event.starts_at, now, zone)}{urgency === 'urgent' ? ' · Within 48 hours' : ''}{overdue ? ' · Outcome not recorded' : ''}{event.status === 'adjourned' ? ' · Adjourned' : ''}</small>
            {event.notes && <p className="muted-copy mt-1">{event.notes}</p>}
            <div className="flex flex-wrap gap-2 mt-2">
              {canManage && <Button size="sm" variant="outline" onClick={() => openEdit(event)}><Pencil size={13}/> Edit date</Button>}
              <Button size="sm" variant="outline" onClick={() => setOutcomeFor({ id: event.id, status: 'completed', outcome: event.outcome ?? '' })}>Record outcome</Button>
              <Button size="sm" variant="outline" onClick={() => openDraft({ kind: event.kind as EventKind, title: event.title, court: event.court ?? matter.court ?? '', location: event.location ?? '' }, event.id)}>Adjourn to new date</Button>
              <Button size="sm" variant="ghost" onClick={() => setOutcomeFor({ id: event.id, status: 'vacated', outcome: event.outcome ?? '' })}>Vacated</Button>
              {canManage && <Button size="sm" variant="ghost" aria-label={`Delete ${event.title}`} onClick={() => { if (window.confirm(`Delete "${event.title}"? This cannot be undone.`)) remove.mutate(event.id); }}><Trash2 size={13}/></Button>}
            </div>
          </div>
        </article>;
      })}
    </div>

    {query.isFetchNextPageError && <div className="notice-band mt-4" role="alert">Older court dates could not be loaded. Please retry.</div>}
    {query.hasNextPage && <div className="mt-4 flex justify-center"><Button variant="outline" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{query.isFetchingNextPage ? 'Loading more dates…' : 'Load next 100 dates'}</Button></div>}
    {history.length > 0 && <>
      <div className="section-heading mt-6"><div><h2>History</h2><p>Completed, adjourned and vacated dates.</p></div></div>
      <div className="task-list">
        {history.map(event => <article className="task-item" key={event.id}>
          <div className="min-w-0 flex-1">
            <h3>{event.title} <small className="muted-copy">· {EVENT_KIND_LABELS[event.kind as EventKind] ?? event.kind}</small></h3>
            <p>{formatEventWhen(event.starts_at, now, zone)} · {event.status}</p>
            {event.outcome && <p className="muted-copy">{event.outcome}</p>}
          </div>
        </article>)}
      </div>
    </>}

    {addOpen && <Modal title={editingId ? 'Edit court date' : adjournedId ? 'Adjourn to a new date' : 'Add a date'} onClose={() => { setAddOpen(false); setAdjournedId(null); setEditingId(null); }}>
      <form className="form-stack" onSubmit={submitDraft}>
        <label>What is it<select className="select-field" value={draft.kind} onChange={e => setDraft({ ...draft, kind: e.target.value as EventKind })}>{EVENT_KINDS.map(kind => <option key={kind} value={kind}>{EVENT_KIND_LABELS[kind]}</option>)}</select></label>
        <label>Title (optional)<input className="field" maxLength={200} placeholder={EVENT_KIND_LABELS[draft.kind]} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })}/></label>
        <label>Start date and time ({zone})<input className="field" type="datetime-local" required value={draft.startsAt} onChange={e => setDraft({ ...draft, startsAt: e.target.value })}/></label>
        <label>End date and time (optional, {zone})<input className="field" type="datetime-local" value={draft.endsAt} min={draft.startsAt} onChange={e => setDraft({ ...draft, endsAt: e.target.value })}/></label>
        <label>Court<input className="field" maxLength={200} placeholder="e.g. Murwillumbah Local Court" value={draft.court} onChange={e => setDraft({ ...draft, court: e.target.value })}/></label>
        <label>Courtroom or location<input className="field" maxLength={200} value={draft.location} onChange={e => setDraft({ ...draft, location: e.target.value })}/></label>
        <label>Notes<textarea className="field" maxLength={4000} rows={3} value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })}/></label>
        {adjournedId && <p className="muted-copy">The previous date will be marked as adjourned when this replacement is saved.</p>}
        <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Saving…' : editingId ? 'Save changes' : adjournedId ? 'Adjourn and add date' : 'Save date'}</Button>
      </form>
    </Modal>}

    {outcomeFor && <Modal title={outcomeFor.status === 'vacated' ? 'Mark as vacated' : 'Record outcome'} onClose={() => setOutcomeFor(null)}>
      <form className="form-stack" onSubmit={e => { e.preventDefault(); update.mutate({ id: outcomeFor.id, status: outcomeFor.status, outcome: outcomeFor.outcome }); }}>
        <label>Outcome or note<textarea className="field" rows={4} maxLength={4000} required={outcomeFor.status === 'completed'} placeholder={outcomeFor.status === 'completed' ? 'Record what happened at court…' : 'Optional note about why the date was vacated…'} value={outcomeFor.outcome} onChange={e => setOutcomeFor({ ...outcomeFor, outcome: e.target.value })}/></label>
        <p className="muted-copy">After this, add the next date if there is one so the matter is never left without a date.</p>
        <Button type="submit" disabled={update.isPending}>{update.isPending ? 'Saving…' : outcomeFor.status === 'vacated' ? 'Mark vacated' : 'Mark completed'}</Button>
      </form>
    </Modal>}

    {detailsOpen && <Modal title="Court details" onClose={() => setDetailsOpen(false)}>
      <form className="form-stack" onSubmit={e => { e.preventDefault(); saveDefence.mutate(); }}>
        <label>Court<input className="field" maxLength={200} value={details.court} onChange={e => setDetails({ ...details, court: e.target.value })}/></label>
        <label>Charges<textarea className="field" rows={3} maxLength={2000} value={details.charges} onChange={e => setDetails({ ...details, charges: e.target.value })}/></label>
        <label>Bail<select className="select-field" value={details.bailStatus} onChange={e => setDetails({ ...details, bailStatus: e.target.value })}>{BAIL_STATUSES.map(v => <option key={v} value={v}>{BAIL_LABELS[v]}</option>)}</select></label>
        <label>Legal Aid<select className="select-field" value={details.legalAidStatus} onChange={e => setDetails({ ...details, legalAidStatus: e.target.value })}>{LEGAL_AID_STATUSES.map(v => <option key={v} value={v}>{LEGAL_AID_LABELS[v]}</option>)}</select></label>
        <label>Legal Aid reference<input className="field" maxLength={100} value={details.legalAidReference} onChange={e => setDetails({ ...details, legalAidReference: e.target.value })}/></label>
        <label>Disclosure<select className="select-field" value={details.disclosureStatus} onChange={e => setDetails({ ...details, disclosureStatus: e.target.value })}>{DISCLOSURE_STATUSES.map(v => <option key={v} value={v}>{DISCLOSURE_LABELS[v]}</option>)}</select></label>
        <Button type="submit" disabled={saveDefence.isPending}>{saveDefence.isPending ? 'Saving…' : 'Save details'}</Button>
      </form>
    </Modal>}
  </section>;
}
