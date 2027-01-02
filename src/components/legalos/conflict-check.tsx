import { useState, type FormEvent } from 'react';
import { partyRoleLabel } from '@/lib/legalos/party-utils';
import { useMutation } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Download, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Status } from '@/components/legalos/primitives';
import { useFirm } from '@/components/legalos/firm-context';
import { runConflictSearch } from '@/lib/legalos/crm.functions';
import { buildCrmCsv } from '@/lib/legalos/crm-utils';

const titleCase = (value: string) => value.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase());
const day = (value: string) => new Date(value).toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric' });
type ConflictParty = { id: string; name: string; role: string; email: string | null; phone: string | null; matter_reference: string | null; matter_title: string | null; client_name: string | null; notes: string };

export function ConflictCheck({ onOpenClient }: { onOpenClient: (clientId: string) => void }) {
  const { firm } = useFirm();
  const firmId = firm?.id ?? '';
  const search = useServerFn(runConflictSearch);
  const [term, setTerm] = useState('');
  const mutation = useMutation({
    mutationFn: (value: string) => search({ data: { firmId, term: value } }),
    onError: error => toast.error(error.message),
  });
  const result = mutation.data;
  const total = result ? result.clients.length + result.enquiries.length + result.matters.length + result.communications.length + result.parties.length + result.contacts.length : 0;
  const submit = (event: FormEvent) => { event.preventDefault(); if (term.trim().length >= 2) mutation.mutate(term.trim()); };
  const exportResults = () => {
    if (!result) return;
    const rows: unknown[][] = [
      ...result.clients.map(row => ['Client', row.name, row.email, row.phone, titleCase(row.status), '']),
      ...result.contacts.map(row => ['Client contact', row.name, row.email, row.phone, row.archived_at ? 'Archived' : 'Active', [row.relationship, row.client_name].filter(Boolean).join(' · ')]),
      ...result.enquiries.map(row => ['Enquiry', row.name, row.email, row.phone, titleCase(row.status), row.practice_area]),
      ...result.matters.map(row => ['Matter', row.title, row.reference, row.client_name, titleCase(row.status), row.practice_area]),
      ...(result.parties as ConflictParty[]).map(row => [`Party (${partyRoleLabel(row.role)})`, row.name, row.email || row.matter_reference, row.phone || row.client_name, '', [row.matter_title, row.notes].filter(Boolean).join(' · ')]),
      ...result.communications.map(row => ['Communication', row.subject || titleCase(row.channel), row.client_name, day(row.occurred_at), '', row.excerpt]),
    ];
    const csv = buildCrmCsv(['Record type', 'Name / title', 'Email / reference', 'Phone / client', 'Status', 'Detail'], [['Search term', result.term, '', '', '', `Run ${new Date(result.searchedAt).toLocaleString('en-AU')}`], ...rows]);
    const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url; link.download = 'legalos-conflict-search.csv'; link.click();
    URL.revokeObjectURL(url);
  };

  return <section className="conflict-check" aria-label="Conflict check">
    <form className="filter-bar" onSubmit={submit} role="search">
      <div className="directory-search"><Search size={14}/><input className="field" aria-label="Name to check" placeholder="Person, company, email or phone to check…" value={term} onChange={event => setTerm(event.target.value)} maxLength={100}/></div>
      <Button type="submit" size="sm" disabled={mutation.isPending || term.trim().length < 2}>{mutation.isPending ? 'Searching…' : 'Run conflict search'}</Button>
      {result && <Button type="button" size="sm" variant="outline" onClick={exportResults}><Download size={14}/> Export CSV</Button>}
    </form>
    {!result && !mutation.isPending && <p className="muted-copy">Searches client names, client contacts (including archived contacts), contact details, enquiries, matter titles and references, and recorded communications. People recorded on a matter (co-accused, witnesses, complainants, prosecutors and other contacts) are searched by name, email and phone as well.</p>}
    {mutation.isPending && <p role="status">Searching firm records…</p>}
    {result && !result.partyContactSearchAvailable && <div className="notice-band" role="status">Related-person email and phone fields are not available in the database yet. This search includes their names and notes only; apply the pending contact-details migration before relying on contact-detail conflict searches.</div>}
    {result && <div aria-live="polite">
      <div className="crm-register-meta"><span>{total} {total === 1 ? 'match' : 'matches'} for “{result.term}”</span><span>Run {new Date(result.searchedAt).toLocaleString('en-AU')}</span>{total === 0 && <span>No records matched in the fields searched</span>}</div>
      {result.clients.length > 0 && <div className="table-wrap"><h3 className="conflict-heading">Clients ({result.clients.length})</h3><table className="data-table"><thead><tr><th>Name</th><th>Contact</th><th>Status</th><th/></tr></thead><tbody>{result.clients.map(row => <tr key={row.id}><td>{row.name}</td><td>{[row.email, row.phone].filter(Boolean).join(' · ') || '—'}</td><td><Status value={titleCase(row.status)}/></td><td><Button size="sm" variant="ghost" onClick={() => onOpenClient(row.id)}>Open</Button></td></tr>)}</tbody></table></div>}
      {result.contacts.length > 0 && <div className="table-wrap"><h3 className="conflict-heading">Client contacts ({result.contacts.length})</h3><table className="data-table"><thead><tr><th>Name</th><th>Contact</th><th>Relationship</th><th>Client</th><th>Status</th><th/></tr></thead><tbody>{result.contacts.map(row => <tr key={row.id}><td>{row.name}</td><td>{[row.email,row.phone].filter(Boolean).join(' · ') || '—'}</td><td>{row.relationship}</td><td>{row.client_name || '—'}</td><td>{row.archived_at ? 'Archived' : 'Active'}</td><td><Button size="sm" variant="ghost" onClick={() => onOpenClient(row.client_id)}>Open client</Button></td></tr>)}</tbody></table></div>}
      {result.matters.length > 0 && <div className="table-wrap"><h3 className="conflict-heading">Matters ({result.matters.length})</h3><table className="data-table"><thead><tr><th>Matter</th><th>Reference</th><th>Client</th><th>Status</th><th/></tr></thead><tbody>{result.matters.map(row => <tr key={row.id}><td>{row.title}</td><td>{row.reference || '—'}</td><td>{row.client_name || '—'}</td><td><Status value={titleCase(row.status)}/></td><td>{row.client_id && <Button size="sm" variant="ghost" onClick={() => onOpenClient(row.client_id!)}>Open client</Button>}</td></tr>)}</tbody></table></div>}
      {result.parties.length > 0 && <div className="table-wrap"><h3 className="conflict-heading">People on matters ({result.parties.length})</h3><table className="data-table"><thead><tr><th>Name</th><th>Contact</th><th>Role</th><th>Matter</th><th>Client</th><th>Note</th></tr></thead><tbody>{(result.parties as ConflictParty[]).map(row => <tr key={row.id}><td>{row.name}</td><td>{[row.email, row.phone].filter(Boolean).join(' · ') || '—'}</td><td>{partyRoleLabel(row.role)}</td><td>{[row.matter_reference, row.matter_title].filter(Boolean).join(' · ') || '—'}</td><td>{row.client_name || '—'}</td><td className="table-subtext">{row.notes || '—'}</td></tr>)}</tbody></table></div>}
      {result.enquiries.length > 0 && <div className="table-wrap"><h3 className="conflict-heading">Enquiries ({result.enquiries.length})</h3><table className="data-table"><thead><tr><th>Name</th><th>Contact</th><th>Practice area</th><th>Status</th><th>Received</th></tr></thead><tbody>{result.enquiries.map(row => <tr key={row.id}><td>{row.name}</td><td>{[row.email, row.phone].filter(Boolean).join(' · ') || '—'}</td><td>{row.practice_area || '—'}</td><td><Status value={titleCase(row.status)}/></td><td>{day(row.created_at)}</td></tr>)}</tbody></table></div>}
      {result.communications.length > 0 && <div className="table-wrap"><h3 className="conflict-heading">Communications ({result.communications.length})</h3><table className="data-table"><thead><tr><th>Subject</th><th>Client</th><th>Excerpt</th><th>Date</th></tr></thead><tbody>{result.communications.map(row => <tr key={row.id}><td>{row.subject || titleCase(row.channel)}</td><td>{row.client_name || '—'}</td><td className="table-subtext">{row.excerpt}</td><td>{day(row.occurred_at)}</td></tr>)}</tbody></table></div>}
    </div>}
  </section>;
}
