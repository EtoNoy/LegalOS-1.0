import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Button } from '@/components/ui/button';
import { getClientActivityPage } from '@/lib/legalos/crm.functions';
import { useScheduleZone } from './schedule-zone';

const limit = 20;

type Scope = { firmId: string; clientId: string; matterId: string };

// Reuse the client history endpoint. The profile snapshot can contain only
// other matters when this file has been quiet for a while.
export function MatterCorrespondence({ firmId, clientId, matterId }: Scope) {
  const zone = useScheduleZone();
  const load = useServerFn(getClientActivityPage);
  const [offset, setOffset] = useState(0);
  const page = useQuery({
    queryKey: ['crm', firmId, 'client-activity', clientId, matterId, offset],
    queryFn: () => load({ data: { firmId, clientId, matterId, offset, limit } }),
    retry: false,
  });
  const data = page.data;
  const end = offset + (data?.records.length ?? 0);
  return <section className="profile-section" aria-label="Matter correspondence" aria-busy={page.isFetching}>
    <div className="section-heading">
      <div><h2>Correspondence &amp; notes</h2><p>Linked to this matter · Times in {zone}</p></div>
    </div>
    {page.isPending ? <p role="status">Loading correspondence…</p>
      : page.isError ? <div role="alert">Could not load correspondence. <Button size="sm" variant="outline" onClick={() => void page.refetch()}>Retry</Button></div>
      : data && <>
        {data.records.length ? <div className="profile-list">
          {data.records.map(record => <details key={record.id} className="py-2">
            <summary className="cursor-pointer wrap-anywhere">
              <strong>{record.subject || record.channel.replaceAll('_', ' ')}</strong>
              <span className="block muted-copy">{record.channel === 'internal_note' ? 'Internal note' : record.direction + ' · ' + record.channel.replaceAll('_', ' ')} · <time dateTime={record.occurred_at}>{new Date(record.occurred_at).toLocaleString('en-AU', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' })}</time></span>
            </summary>
            <p className="mt-2 whitespace-pre-wrap wrap-anywhere">{record.body || 'No details recorded.'}</p>
          </details>)}
        </div> : <p>{offset ? 'No more records on this page.' : 'No correspondence linked to this matter.'}</p>}
        {(offset > 0 || data.total > 0) && <div className="live-records-pagination">
          <span aria-live="polite">{data.records.length ? `${offset + 1}–${end} of ${data.total}` : `${data.total} records`}</span>
          <Button size="sm" variant="outline" disabled={!offset || page.isFetching} onClick={() => setOffset(Math.max(0, offset - limit))}>Newer</Button>
          <Button size="sm" variant="outline" disabled={!data.records.length || end >= data.total || page.isFetching} onClick={() => setOffset(end)}>Older</Button>
        </div>}
      </>}
  </section>;
}
