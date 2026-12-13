import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Button } from '@/components/ui/button';
import { Search } from 'lucide-react';
import { PageHeading, SectionHeading, Status } from './primitives';
import { useFirm } from './firm-context';
import { addMember, changeMember, createFirm, getMembers, saveFirm } from '@/lib/legalos/firm.functions';
type MemberRole = 'owner' | 'solicitor' | 'staff';
type MemberStatus = 'active' | 'suspended' | 'revoked';
type ChangeMemberInput = { firmId: string; id: string; role: MemberRole; status: MemberStatus };

export function FirmOnboarding() {
  const client = useQueryClient(); const create = useServerFn(createFirm);
  const [name, setName] = useState('Frontline Lawyers'); const [email, setEmail] = useState(''); const [phone, setPhone] = useState('');
  const mutation = useMutation({ mutationFn: () => create({ data: { name, email, phone } }), onSuccess: () => client.invalidateQueries({ queryKey: ['workspace'] }) });
  return <><PageHeading title="Your firm" subtitle="Create a firm or ask its owner to add your account."/><form className="form-stack firm-form" onSubmit={e => { e.preventDefault(); mutation.mutate(); }}><label>Firm name<input required maxLength={200} className="field" value={name} onChange={e => setName(e.target.value)}/></label><label>Contact email<input type="email" className="field" value={email} onChange={e => setEmail(e.target.value)}/></label><label>Phone<input className="field" value={phone} onChange={e => setPhone(e.target.value)}/></label>{mutation.error && <p role="alert">{mutation.error.message}</p>}<Button disabled={mutation.isPending}>Create firm</Button></form></>;
}
export function FirmSettings() {
  const { firm, role } = useFirm();
  if (!firm) return <FirmOnboarding/>;
  if (role !== 'owner') return <><PageHeading title="Firm settings" subtitle={firm.name}/><p>Only active firm owners can manage firm details and memberships.</p></>;
  return <OwnerSettings key={firm.id}/>;
}
function OwnerSettings() {
  const { firm, userId } = useFirm(); const client = useQueryClient();
  const get = useServerFn(getMembers); const save = useServerFn(saveFirm); const add = useServerFn(addMember); const change = useServerFn(changeMember);
  const [name,setName] = useState(firm?.name ?? ''); const [email,setEmail] = useState(firm?.contact_email ?? ''); const [phone,setPhone] = useState(firm?.phone ?? ''); const [address,setAddress] = useState(firm?.address ?? '');
  const [memberEmail,setMemberEmail] = useState(''); const [memberRole,setMemberRole] = useState<'owner'|'solicitor'|'staff'>('staff'); const [notice,setNotice] = useState('');
  const [memberSearch,setMemberSearch] = useState('');
  const [memberStatusFilter,setMemberStatusFilter] = useState('all');
  const id = firm?.id ?? '';
  const members = useQuery({ queryKey: ['firm', id, 'members'], queryFn: () => get({ data: { firmId: id } }), enabled: !!firm });
  const memberRows = members.data ?? [];
  const visibleMembers = memberRows.filter(member => {
    const matchesSearch = [member.full_name ?? '', member.email ?? '', member.role, member.status].join(' ').toLowerCase().includes(memberSearch.trim().toLowerCase());
    return matchesSearch && (memberStatusFilter === 'all' || member.status === memberStatusFilter);
  });
  const activeMembers = memberRows.filter(member => member.status === 'active').length;
  const suspendedMembers = memberRows.filter(member => member.status === 'suspended').length;
  const refresh = async () => { await client.invalidateQueries({ queryKey: ['firm',id] }); await client.invalidateQueries({ queryKey: ['workspace'] }); };
  const saveMutation = useMutation({ mutationFn: () => save({ data: { firmId: id,name,email,phone,address } }), onSuccess: async () => { setNotice('Firm details saved.'); await refresh(); } });
  const addMutation = useMutation({ mutationFn: () => add({ data: { firmId: id, email: memberEmail, role: memberRole } }), onSuccess: async () => { setMemberEmail(''); setNotice('Member added.'); await refresh(); } });
  const changeMutation = useMutation({ mutationFn: (data: ChangeMemberInput) => change({ data }), onSuccess: refresh });
  const submit = (e: FormEvent) => { e.preventDefault(); saveMutation.mutate(); };
  if (!firm) return null;
  return <><PageHeading title="Firm settings" subtitle={firm.name}/><form className="form-stack firm-form" onSubmit={submit}><label>Firm name<input required className="field" value={name} onChange={e=>setName(e.target.value)}/></label><label>Contact email<input type="email" className="field" value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Phone<input className="field" value={phone} onChange={e=>setPhone(e.target.value)}/></label><label>Address<input className="field" value={address} onChange={e=>setAddress(e.target.value)}/></label><Button disabled={saveMutation.isPending}>Save firm details</Button></form><section className="mt-10"><SectionHeading title="Firm membership" subtitle="Members must register their own LegalOS account first."/><form className="inline-task-form" onSubmit={e=> { e.preventDefault(); addMutation.mutate(); }}><input type="email" required className="field" aria-label="Member email" placeholder="Member email" value={memberEmail} onChange={e=>setMemberEmail(e.target.value)}/><select className="select-field" aria-label="New member role" value={memberRole} onChange={e=> { const r=e.target.value; if(r==='owner'||r==='solicitor'||r==='staff') setMemberRole(r); }}><option value="staff">Staff</option><option value="solicitor">Solicitor</option><option value="owner">Firm Owner</option></select><Button disabled={addMutation.isPending}>Add member</Button></form><div className="stats-row staff-membership-stats">
      <div className="stat"><div className="stat-label">Team members</div><div className="stat-number">{memberRows.length}</div></div>
      <div className="stat"><div className="stat-label">Active</div><div className="stat-number">{activeMembers}</div></div>
      <div className="stat"><div className="stat-label">Suspended</div><div className="stat-number">{suspendedMembers}</div></div>
    </div>
    <div className="filter-bar staff-member-filters">
      <div className="directory-search"><Search size={14}/><input className="field" aria-label="Search team members" placeholder="Search name, email or role…" value={memberSearch} onChange={e=>setMemberSearch(e.target.value)}/></div>
      <select className="select-field" aria-label="Filter membership status" value={memberStatusFilter} onChange={e=>setMemberStatusFilter(e.target.value)}><option value="all">All memberships</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="revoked">Revoked</option></select>
    </div>
    {members.isPending ? <p role="status">Loading team members…</p> : members.error ? <div className="notice-band" role="alert">{members.error.message}</div> : <div className="table-wrap"><table className="data-table"><thead><tr><th>Team member</th><th>Role</th><th>Membership</th><th>Added</th></tr></thead><tbody>{visibleMembers.map(m=><tr key={m.id}><td><div className="table-name">{m.user_id===userId ? 'You' : m.full_name || 'Member profile unavailable'}</div><div className="table-subtext">{m.email || 'Email not available'}</div></td><td><select aria-label={`Role for ${m.full_name || m.email || 'member'}`} className="select-field" value={m.role} disabled={m.user_id===userId||changeMutation.isPending} onChange={e=> { const r=e.target.value; if(r==='owner'||r==='solicitor'||r==='staff') changeMutation.mutate({ firmId:id,id:m.id,role:r,status:m.status }); }}><option value="owner">Firm Owner</option><option value="solicitor">Solicitor</option><option value="staff">Staff</option></select></td><td><select aria-label={`Status for ${m.full_name || m.email || 'member'}`} className="select-field" value={m.status} disabled={m.user_id===userId||changeMutation.isPending} onChange={e=> { const s=e.target.value; if(s==='active'||s==='suspended'||s==='revoked') changeMutation.mutate({ firmId:id,id:m.id,role:m.role,status:s }); }}><option value="active">Active</option><option value="suspended">Suspended</option><option value="revoked">Revoked</option></select></td><td className="mono">{m.created_at ? new Date(m.created_at).toLocaleDateString('en-AU',{day:'2-digit',month:'short',year:'numeric'}) : '—'}</td></tr>)}</tbody></table>{!visibleMembers.length && <div className="empty-state"><h2>No matching team members</h2><p>Change the search or membership filter.</p></div>}</div>}</section>{[saveMutation.error,addMutation.error,changeMutation.error,members.error].filter(Boolean).map((error,i)=><p role="alert" key={i}>{error?.message}</p>)}{notice&&<p role="status" className="notice-band">{notice}</p>}<p className="sample-note">Your own role and membership cannot be changed here. Detailed per-feature permissions are not yet configurable; role changes apply the current LegalOS role rules.</p><SectionHeading title="Audit history"/><AuditLink/></>;
}
function AuditLink() { return <p className="muted-copy">Firm and membership changes are recorded automatically. Open Audit events from Overview to read the history.</p>; }
