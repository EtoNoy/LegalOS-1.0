import { useScheduleZone } from './schedule-zone';
import { useTaskClock } from '@/hooks/use-task-clock';
import { useMemo, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getFirmEvents } from '@/lib/legalos/events.functions';
import { EVENT_KIND_LABELS, eventUrgency, isActiveEvent, type EventKind } from '@/lib/legalos/event-utils';
import { courtListRange, groupEventsByDay, type CourtListRange } from '@/lib/legalos/court-list-utils';
import { useFirm } from './firm-context';
import { FirmOnboarding } from './firm-settings';
import { PageHeading } from './primitives';

const PAGE_SIZE = 100;

const RANGES: { id: CourtListRange; label: string }[] = [
  { id: 'this-week', label: 'This week' },
  { id: 'next-7', label: 'Next 7 days' },
  { id: 'next-14', label: 'Next 14 days' },
  { id: 'next-30', label: 'Next 30 days' },
];

export function CourtList() {
  const { firm } = useFirm();
  const firmId = firm?.id ?? '';
  const loadEvents = useServerFn(getFirmEvents);
  const [rangeId, setRangeId] = useState<CourtListRange>('this-week');
  const [includeDone, setIncludeDone] = useState(false);
  const zone = useScheduleZone();
  const { todayStart } = useTaskClock(zone);
  const range = useMemo(() => courtListRange(rangeId, new Date(todayStart), zone), [rangeId, todayStart, zone]);
  const query = useInfiniteQuery({
    queryKey: ['firm', firmId, 'events', 'court-list', range.from.toISOString(), range.to.toISOString()],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => loadEvents({ data: { firmId, from: range.from.toISOString(), to: range.to.toISOString(), offset: pageParam, limit: PAGE_SIZE } }),
    getNextPageParam: lastPage => lastPage.offset + lastPage.events.length < lastPage.total
      ? lastPage.offset + lastPage.events.length
      : undefined,
    enabled: !!firmId,
  });
  if (!firm) return <FirmOnboarding />;
  const allEvents = query.data?.pages.flatMap(page => page.events) ?? [];
  const totalEvents = query.data?.pages[0]?.total ?? 0;
  const events = allEvents.filter(event => includeDone || isActiveEvent(event));
  const days = groupEventsByDay(events, zone);
  const fmt = (date: Date, options: Intl.DateTimeFormatOptions) => date.toLocaleDateString('en-AU', { ...options, timeZone: zone });
  const rangeLabel = `${fmt(range.from, { day: 'numeric', month: 'short' })} – ${fmt(new Date(range.to.getTime() - 1), { day: 'numeric', month: 'short', year: 'numeric' })}`;

  return <>
    <PageHeading eyebrow="COURT & HEARINGS" title="Court list" subtitle={`${firm.name} · ${rangeLabel} · ${zone}`}>
      <Button size="sm" disabled={query.isPending || query.isError || query.hasNextPage || query.isFetching || allEvents.length !== totalEvents} onClick={() => window.print()}><Printer size={14}/> Print complete list</Button>
    </PageHeading>
    <div className="filter-bar court-list-controls">
      <select className="select-field" aria-label="Range" value={rangeId} onChange={event => setRangeId(event.target.value as CourtListRange)}>{RANGES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
      <label className="firm-calendar-completed"><input type="checkbox" checked={includeDone} onChange={event => setIncludeDone(event.target.checked)}/> Include completed, adjourned and vacated</label>
    </div>
    {query.hasNextPage && <div className="notice-band mb-4"><span>Loaded {allEvents.length} of {totalEvents} court dates. Load the remaining dates before printing so the court list is complete.</span><Button size="sm" variant="outline" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{query.isFetchingNextPage ? 'Loading…' : 'Load next 100 court dates'}</Button></div>}
    {query.isPending ? <p role="status">Loading court dates…</p> : query.error ? <div className="notice-band" role="alert">{query.error.message}</div> : days.length === 0
      ? <div className="empty-state compact"><h2>No court dates in this range</h2><p>Dates added to matters appear here automatically.</p></div>
      : days.map(day => <section className="court-list-day" key={day.key}>
        <h2>{fmt(day.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h2>
        <table className="court-list-table"><thead><tr><th>Time</th><th>Client</th><th>Matter</th><th>What</th><th>Court</th></tr></thead><tbody>
          {day.events.map(event => <tr key={event.id} className={isActiveEvent(event) && eventUrgency(event.starts_at) === 'urgent' ? 'court-list-urgent' : ''}>
            <td>{new Date(event.starts_at).toLocaleTimeString('en-AU', { timeZone: zone, hour: 'numeric', minute: '2-digit' })}</td>
            <td>{event.client_name || '—'}</td>
            <td>{[event.matter_reference, event.matter_title].filter(Boolean).join(' · ') || '—'}</td>
            <td>{EVENT_KIND_LABELS[event.kind as EventKind] ?? event.kind}{event.status !== 'scheduled' ? ` (${event.status})` : ''}</td>
            <td>{[event.court, event.location].filter(Boolean).join(', ') || '—'}</td>
          </tr>)}
        </tbody></table>
      </section>)}
  </>;
}
