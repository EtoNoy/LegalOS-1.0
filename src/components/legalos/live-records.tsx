import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Button } from '@/components/ui/button';
import { getFirmRecords } from '@/lib/legalos/firm.functions';
import { PageHeading } from './primitives';
import { useFirm } from './firm-context';
import { FirmOnboarding } from './firm-settings';

type Kind = 'clients'|'matters'|'enquiries'|'documents'|'invoices'|'payments'|'communications'|'tasks'|'audit_events';
const PAGE_SIZE = 100;

export function LiveRecords({ kind, title }: { kind: Kind; title: string }) {
  const { firm, role } = useFirm();
  const get = useServerFn(getFirmRecords);
  const [search, setSearch] = useState('');
  const permitted = !(['invoices','payments'].includes(kind) && role === 'staff') && !(kind === 'audit_events' && role !== 'owner');
  const id = firm?.id ?? '';
  const query = useInfiniteQuery({
    queryKey: ['firm', id, kind],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => get({ data: { firmId: id, kind, offset: pageParam, limit: PAGE_SIZE } }),
    getNextPageParam: (lastPage, pages) => lastPage.length === PAGE_SIZE ? pages.length * PAGE_SIZE : undefined,
    enabled: !!firm && permitted,
  });
  if (!firm) return <FirmOnboarding/>;

  const records = query.data?.pages.flatMap(page => page) ?? [];
  const rows = records.map(row => ({
    id: String(row.id),
    name: 'name' in row ? row.name : 'title' in row ? row.title : 'number' in row ? row.number : 'subject' in row ? row.subject : 'action' in row ? `${row.action} · ${row.table_name ?? ''}` : 'Payment',
    status: 'status' in row ? row.status : 'completed' in row ? row.completed ? 'Completed' : 'Open' : '',
    date: 'created_at' in row ? row.created_at : '',
  }));
  const visible = rows.filter(row => `${row.name} ${row.id} ${row.status}`.toLowerCase().includes(search.trim().toLowerCase()));

  return <>
    <PageHeading title={title} subtitle={firm.name}/>
    {!permitted ? <p>This area is restricted to {kind === 'audit_events' ? 'firm owners' : 'firm owners and solicitors'}.</p> : <>
      <div className="filter-bar">
        <input className="field" aria-label={`Search ${kind}`} placeholder={`Search ${title.toLowerCase()}…`} value={search} onChange={event => setSearch(event.target.value)}/>
      </div>
      {query.isPending ? <p role="status">Loading {title.toLowerCase()}…</p> : query.error ? <div className="notice-band" role="alert">{query.error.message}</div> : visible.length ? <>
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Record</th><th>Reference</th><th>Status</th><th>Created</th></tr></thead>
            <tbody>{visible.map(row => <tr key={row.id}>
              <td>{row.name}</td><td className="mono">{row.id}</td><td>{row.status}</td>
              <td>{row.date && Number.isFinite(new Date(row.date).getTime()) ? new Date(row.date).toLocaleDateString('en-AU') : '—'}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="live-records-pagination" aria-live="polite">
          <span>Loaded {records.length} {title.toLowerCase()} record{records.length === 1 ? '' : 's'}{query.hasNextPage ? ' · more available' : ''}</span>
          {query.hasNextPage && <Button size="sm" variant="outline" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
            {query.isFetchingNextPage ? 'Loading…' : `Load next ${PAGE_SIZE}`}
          </Button>}
        </div>
      </> : <div className="empty-state">
        <h2>{records.length ? 'No matching records' : `No ${title.toLowerCase()} yet`}</h2>
        <p>{records.length ? 'Try a different search term.' : 'No records have been added to this firm.'}</p>
        {query.hasNextPage && <Button size="sm" variant="outline" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{query.isFetchingNextPage ? 'Loading…' : 'Load more records'}</Button>}
      </div>}
    </>}
    <p className="sample-note">{kind === 'documents' ? 'Document file upload and sharing are not enabled yet.' : kind === 'invoices' ? 'Payment processing and trust accounting are not enabled.' : ''}</p>
  </>;
}
