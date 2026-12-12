import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { getFirmRecords } from '@/lib/legalos/firm.functions';
import { PageHeading } from './primitives';
import { useFirm } from './firm-context';
import { FirmOnboarding } from './firm-settings';
type Kind = 'clients'|'matters'|'enquiries'|'documents'|'invoices'|'payments'|'communications'|'tasks'|'audit_events';
export function LiveRecords({ kind, title }: { kind: Kind; title: string }) {
  const { firm, role } = useFirm(); const get = useServerFn(getFirmRecords); const [search,setSearch] = useState('');
  const permitted = !(['invoices','payments'].includes(kind) && role === 'staff') && !(kind === 'audit_events' && role !== 'owner');
  const id = firm?.id ?? '';
  const query = useQuery({ queryKey:['firm',id,kind], queryFn:()=>get({data:{firmId:id,kind}}), enabled: !!firm && permitted });
  if (!firm) return <FirmOnboarding/>;
  const rows = (query.data ?? []).map(row => ({ id: String(row.id), name: 'name' in row ? row.name : 'title' in row ? row.title : 'number' in row ? row.number : 'subject' in row ? row.subject : 'action' in row ? `${row.action} · ${row.table_name ?? ''}` : 'Payment', status: 'status' in row ? row.status : 'completed' in row ? row.completed ? 'Completed' : 'Open' : '', date: row.created_at }));
  const visible = rows.filter(row=>`${row.name} ${row.id} ${row.status}`.toLowerCase().includes(search.toLowerCase()));
  return <><PageHeading title={title} subtitle={firm.name}/>{!permitted ? <p>This area is restricted to {kind==='audit_events' ? 'firm owners' : 'firm owners and solicitors'}.</p> : <><div className="filter-bar"><input className="field" aria-label={`Search ${kind}`} placeholder={`Search ${title.toLowerCase()}…`} value={search} onChange={e=>setSearch(e.target.value)}/></div>{query.isPending ? <p role="status">Loading…</p> : query.error ? <p role="alert">{query.error.message}</p> : visible.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>Record</th><th>Reference</th><th>Status</th><th>Created</th></tr></thead><tbody>{visible.map(row=><tr key={row.id}><td>{row.name}</td><td className="mono">{row.id}</td><td>{row.status}</td><td>{new Date(row.date).toLocaleDateString('en-AU')}</td></tr>)}</tbody></table><p className="sample-note">Latest 100 records.</p></div> : <div className="empty-state"><h2>No {title.toLowerCase()} yet</h2><p>No records have been added to this firm.</p></div>}</>}<p className="sample-note">{kind==='documents' ? 'Document file upload and sharing are not enabled yet.' : kind==='invoices' ? 'Payment processing and trust accounting are not enabled.' : ''}</p></>;
}
