import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Trash2, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useFirm } from './firm-context';
import { addMatterParty, deleteMatterParty, getMatterParties } from '@/lib/legalos/parties.functions';
import { PARTY_ROLES, PARTY_ROLE_LABELS, partyRoleLabel, type PartyRole } from '@/lib/legalos/party-utils';

export function MatterParties({ matterId, onChanged }: { matterId: string; onChanged?: () => void | Promise<void> }) {
  const { firm, role } = useFirm();
  const firmId = firm?.id ?? '';
  const canManage = role === 'owner' || role === 'solicitor';
  const queryClient = useQueryClient();
  const load = useServerFn(getMatterParties);
  const add = useServerFn(addMatterParty);
  const remove = useServerFn(deleteMatterParty);
  const [name, setName] = useState('');
  const [partyRole, setPartyRole] = useState<PartyRole>('co_accused');
  const [notes, setNotes] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const queryKey = ['firm', firmId, 'matter-parties', matterId];
  const query = useQuery({ queryKey, queryFn: () => load({ data: { firmId, matterId } }), enabled: !!firmId });
  const create = useMutation({
    mutationFn: () => add({ data: { firmId, matterId, name, role: partyRole, notes, email, phone } }),
    onSuccess: async () => { setName(''); setNotes(''); setEmail(''); setPhone(''); toast.success('Person added.'); await queryClient.invalidateQueries({ queryKey }); await onChanged?.(); },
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
        <div className="min-w-0 flex-1"><h3>{person.name} <small className="muted-copy">· {partyRoleLabel(person.role)}</small></h3>{person.email && <p><a className="text-link" href={`mailto:${person.email}`}>{person.email}</a></p>}{person.phone && <p><a className="text-link" href={`tel:${person.phone}`}>{person.phone}</a></p>}{person.notes && <p className="muted-copy">{person.notes}</p>}</div>
        {canManage && <Button size="sm" variant="ghost" aria-label={`Remove ${person.name}`} onClick={() => { if (window.confirm(`Remove ${person.name} from this matter?`)) del.mutate(person.id); }}><Trash2 size={13}/></Button>}
      </article>)}</div>}
  </section>;
}
