import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Check, Pencil, Trash2, UserPlus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useFirm } from './firm-context';
import { addMatterParty, deleteMatterParty, getMatterParties, updateMatterParty } from '@/lib/legalos/parties.functions';
import { PARTY_ROLES, PARTY_ROLE_LABELS, partyRoleLabel, type PartyRole } from '@/lib/legalos/party-utils';

type MatterPartyRecord = { id: string; name: string; role: string; email: string | null; phone: string | null; notes: string | null; created_at: string };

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
  const query = useQuery<MatterPartyRecord[]>({ queryKey, queryFn: () => load({ data: { firmId, matterId } }), enabled: !!firmId });
  const create = useMutation({
    mutationFn: () => add({ data: { firmId, matterId, name, role: partyRole, notes, email, phone } }),
    onSuccess: async () => { setName(''); setNotes(''); setEmail(''); setPhone(''); toast.success('Person added.'); await queryClient.invalidateQueries({ queryKey }); await onChanged?.(); },
    onError: error => toast.error(error.message),
  });
  const edit = useMutation({
    mutationFn: () => {
      if (!editingPerson) throw new Error('Choose a person to edit.');
      return update({ data: { firmId, ...editingPerson } });
    },
    onSuccess: async () => { setEditingPerson(null); toast.success('Related person updated.'); await queryClient.invalidateQueries({ queryKey }); await onChanged?.(); },
    onError: error => toast.error(error.message),
  });
  const del = useMutation({
    mutationFn: (id: string) => remove({ data: { firmId, id } }),
    onSuccess: async () => { toast.success('Removed.'); await queryClient.invalidateQueries({ queryKey }); await onChanged?.(); },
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
    {query.isPending ? <p role="status">Loading…</p> : query.error ? <div className="notice-band" role="alert">{query.error.message}</div> : query.data.length === 0
      ? <p className="muted-copy mt-3">No one recorded yet. Add co-accused and witnesses as soon as you know them so conflicts are caught.</p>
      : <div className="task-list mt-3">{query.data.map(person => <article className="task-item" key={person.id}>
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
