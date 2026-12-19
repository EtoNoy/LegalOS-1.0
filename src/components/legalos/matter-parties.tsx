import { ProfilePages } from './profile-pages';
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Check, Pencil, Trash2, UserPlus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useFirm } from './firm-context';
import { addMatterParty, deleteMatterParty, getMatterParties, updateMatterParty } from '@/lib/legalos/parties.functions';
import { PARTY_ROLES, PARTY_ROLE_LABELS, partyRoleLabel, type PartyRole } from '@/lib/legalos/party-utils';

export function MatterParties({ matterId, onChanged }: { matterId: string; onChanged?: () => void | Promise<void> }) {
  const { firm, role } = useFirm();
  const firmId = firm?.id ?? '';
  const canManage = role === 'owner' || role === 'solicitor';
  const queryClient = useQueryClient();
  const load = useServerFn(getMatterParties);
  const add = useServerFn(addMatterParty);
  const remove = useServerFn(deleteMatterParty);
  const update = useServerFn(updateMatterParty);
  const [name, setName] = useState('');
  const [partyRole, setPartyRole] = useState<PartyRole>('co_accused');
  const [notes, setNotes] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [editingPerson, setEditingPerson] = useState<{ id: string; name: string; role: PartyRole; email: string; phone: string; notes: string } | null>(null);
  const queryKey = ['firm', firmId, 'matter-parties', matterId];
  const [offset,setOffset]=useState(0);
  const [term,setTerm]=useState('');
  const [filters,setFilters]=useState<{name:string;role:PartyRole|'all'}>({name:'',role:'all'});
  const filtered=!!filters.name || filters.role!=='all';
  const query = useQuery({
    queryKey:[...queryKey,offset,filters],
    queryFn:({signal})=>load({data:{firmId,matterId,offset,...filters},signal}),
    enabled:!!firmId && !!matterId,
  });
  function resetList(){setEditingPerson(null);setOffset(0);setTerm('');setFilters({name:'',role:'all'});}
  const create = useMutation({
    mutationFn: () => add({ data: { firmId, matterId, name, role: partyRole, notes, email, phone } }),
    onSuccess: async () => { resetList(); setName(''); setNotes(''); setEmail(''); setPhone(''); toast.success('Person added.'); await queryClient.invalidateQueries({ queryKey }); await onChanged?.(); },
    onError: error => toast.error(error.message),
  });
  const edit = useMutation({
    mutationFn: () => {
      if (!editingPerson) throw new Error('Choose a person to edit.');
      return update({ data: { firmId, matterId, ...editingPerson } });
    },
    onSuccess: async () => { setEditingPerson(null); toast.success('Related person updated.'); await queryClient.invalidateQueries({ queryKey }); await onChanged?.(); },
    onError: error => toast.error(error.message),
  });
  const del = useMutation({
    mutationFn: (id: string) => remove({ data: { firmId, matterId, id } }),
    onSuccess: async () => { if(query.data?.records.length===1)setOffset(Math.max(0,offset-50)); toast.success('Removed.'); await queryClient.invalidateQueries({ queryKey }); await onChanged?.(); },
    onError: error => toast.error(error.message),
  });
  const submit = (event: FormEvent) => { event.preventDefault(); create.mutate(); };

  return <section className="profile-section matter-parties-section">
    <div className="section-heading"><div><h2>People & related information</h2><p>Record people connected to this matter: co-accused, witnesses, complainants, family members, friends and support contacts. These records also appear in the client’s Related Information section and are included in conflict checks.</p></div></div>
    <form className="filter-bar" onSubmit={submit}>
      <input className="field" required maxLength={200} placeholder="Full name" aria-label="Name" value={name} onChange={event => setName(event.target.value)}/>
      <select className="select-field" aria-label="Role" value={partyRole} onChange={event => setPartyRole(event.target.value as PartyRole)}>{PARTY_ROLES.map(value => <option key={value} value={value}>{PARTY_ROLE_LABELS[value]}</option>)}</select>
      <input className="field" type="email" maxLength={254} placeholder="Email (optional)" aria-label="Email address" value={email} onChange={event => setEmail(event.target.value)}/>
      <input className="field" type="tel" maxLength={40} placeholder="Phone (optional)" aria-label="Phone number" value={phone} onChange={event => setPhone(event.target.value)}/>
      <input className="field" maxLength={2000} placeholder="Relationship / context (optional)" aria-label="Relationship or context note" value={notes} onChange={event => setNotes(event.target.value)}/>
      <Button type="submit" size="sm" disabled={create.isPending}><UserPlus size={14}/> Add</Button>
    </form>
    <fieldset disabled={!!editingPerson}><form className="filter-bar mt-3" onSubmit={e=>{e.preventDefault();setOffset(0);setFilters({...filters,name:term.trim()});}}>
      <input aria-label="Find people by name" className="field" maxLength={200} placeholder="Search all people by name" value={term} onChange={e=>setTerm(e.target.value)}/>
      <select className="select-field" aria-label="Filter by role" value={filters.role} onChange={e=>{setOffset(0);setFilters({name:term.trim(),role:e.target.value as PartyRole|'all'});}}>
        <option value="all">All roles</option>{PARTY_ROLES.map(value=><option key={value} value={value}>{PARTY_ROLE_LABELS[value]}</option>)}
      </select>
      <Button size="sm" type="submit">Search</Button>
      {(filtered || offset>0) && <Button size="sm" type="button" variant="outline" onClick={resetList}>Reset list</Button>}
    </form>
    {query.data && !query.error && <ProfilePages label="People" offset={offset} size={50} shown={query.data.records.length} total={query.data.total} change={setOffset}/>}
    </fieldset>
    {query.isPending ? <p role="status">Loading…</p> : query.error ? <div className="notice-band" role="alert">{query.error.message} <button type="button" onClick={()=>void query.refetch()}>Retry</button></div> : query.data.records.length === 0
      ? <p className="muted-copy mt-3">{filtered?'No people match these filters.':offset?'No records remain on this page.':'No people recorded yet.'}</p>
      : <div className="task-list mt-3">{query.data.records.map(person => <article className="task-item" key={person.id}>
        {editingPerson?.id === person.id ? <form className="form-stack min-w-0 flex-1" onSubmit={event => { event.preventDefault(); edit.mutate(); }}>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label>Name<input className="field" required maxLength={200} value={editingPerson?.name ?? ''} onChange={event => setEditingPerson(current => current ? { ...current, name: event.target.value } : current)}/></label>
            <label>Role<select className="select-field" value={editingPerson?.role ?? 'other'} onChange={event => setEditingPerson(current => current ? { ...current, role: event.target.value as PartyRole } : current)}>{PARTY_ROLES.map(value => <option key={value} value={value}>{PARTY_ROLE_LABELS[value]}</option>)}</select></label>
            <label>Email<input className="field" type="email" maxLength={254} value={editingPerson?.email ?? ''} onChange={event => setEditingPerson(current => current ? { ...current, email: event.target.value } : current)}/></label>
            <label>Phone<input className="field" type="tel" maxLength={40} value={editingPerson?.phone ?? ''} onChange={event => setEditingPerson(current => current ? { ...current, phone: event.target.value } : current)}/></label>
          </div>
          <label>Relationship / context<textarea className="field" rows={2} maxLength={2000} value={editingPerson?.notes ?? ''} onChange={event => setEditingPerson(current => current ? { ...current, notes: event.target.value } : current)}/></label>
          <div className="heading-actions"><Button type="button" size="sm" variant="outline" onClick={() => setEditingPerson(null)}><X size={13}/> Cancel</Button><Button type="submit" size="sm" disabled={edit.isPending}><Check size={13}/> {edit.isPending ? 'Saving…' : 'Save changes'}</Button></div>
        </form> : <>
          <div className="min-w-0 flex-1"><h3>{person.name} <small className="muted-copy">· {partyRoleLabel(person.role)}</small></h3>{person.email && <p><a className="text-link" href={`mailto:${person.email}`}>{person.email}</a></p>}{person.phone && <p><a className="text-link" href={`tel:${person.phone}`}>{person.phone}</a></p>}{person.notes && <p className="muted-copy">{person.notes}</p>}</div>
          {canManage && <div className="heading-actions"><Button size="sm" variant="ghost" aria-label={`Edit ${person.name}`} onClick={() => setEditingPerson({ id: person.id, name: person.name, role: person.role as PartyRole, email: person.email ?? '', phone: person.phone ?? '', notes: person.notes ?? '' })}><Pencil size={13}/></Button><Button size="sm" variant="ghost" aria-label={`Remove ${person.name}`} onClick={() => { if (window.confirm(`Remove ${person.name} from this matter?`)) del.mutate(person.id); }}><Trash2 size={13}/></Button></div>}
        </>}
      </article>)}</div>}
  </section>;
}
