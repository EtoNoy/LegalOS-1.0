import { useRef, useEffect, useState } from 'react';
import { SettingsEdits,useSettingsEdit } from './settings-edits';
import { Link,useSearch,useNavigate,useBlocker } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Activity, ArrowRight, BriefcaseBusiness, Building2, Check, ChevronRight, CreditCard, FileText, Moon, Plug, Search, Settings2, ShieldCheck, SlidersHorizontal, Star, Sun, Users, Workflow } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { addMember, changeMember, createFirm, getFirmSettings, getMembers, getMembershipHistory, getUserPreferences, saveUserPreferences, saveFirm, updateProfile } from '@/lib/legalos/firm.functions';
import { useFirm } from './firm-context';
import { IntakeSettings } from './intake-settings';
import { FirmRequirementTemplates } from './firm-requirement-templates';
import { settingsAnchor, settingsLabels } from './settings-fields';
import { FirmConfigurationSettings, FirmSettingsHistory } from './firm-configuration-settings';
import { PageHeading, SectionHeading } from './primitives';

type MemberRole = 'owner' | 'solicitor' | 'staff';
type MemberStatus = 'active' | 'suspended' | 'revoked';
type SettingKey = 'overview' | 'profile' | 'team' | 'practice' | 'workflows' | 'billing' | 'experience' | 'integrations' | 'security' | 'documents' | 'audit' | 'personal';
type SettingItem = { key: Exclude<SettingKey, 'overview'>; title: string; description: string; icon: typeof Building2 };
const groups: { label: string; items: SettingItem[] }[] = [
  { label: 'Firm administration', items: [
    { key: 'profile', title: 'Firm profile', description: 'Identity, contact details and branding', icon: Building2 },
    { key: 'team', title: 'Team & access', description: 'Members, roles and firm access', icon: Users },
    { key: 'practice', title: 'Practice configuration', description: 'Matter types, statuses and custom fields', icon: BriefcaseBusiness },
    { key: 'workflows', title: 'Workflows & automation', description: 'Requirement templates and team checklists', icon: Workflow },
    { key: 'billing', title: 'Billing & finance', description: 'Invoice defaults, payment terms and tax', icon: CreditCard },
    { key: 'experience', title: 'Client experience', description: 'Enquiries, communications and reviews', icon: Star },
    { key: 'integrations', title: 'Integrations', description: 'Browse the integrations directory', icon: Plug },
    { key: 'security', title: 'Security & privacy', description: 'Security contacts, review dates and policy records', icon: ShieldCheck },
    { key: 'documents', title: 'Documents & data', description: 'Upload category, folders and retention guidance', icon: FileText },
    { key: 'audit', title: 'Audit & compliance', description: 'Firm activity, audit events and configuration changes', icon: Activity },
  ] },
  { label: 'Personal', items: [{ key: 'personal', title: 'My preferences', description: 'Profile, appearance, calendar and notifications', icon: SlidersHorizontal }] },
];
const subtitles: Record<SettingKey, string> = {
  overview: 'Manage the way your firm and LegalOS workspace operate.',
  profile: 'The firm identity used throughout LegalOS and in client-facing material.',
  team: 'Manage who belongs to this firm and the role assigned to each member.',
  practice: 'Configure the legal work your firm handles and the structure used to track it.',
  workflows: 'Create repeatable processes that help the team handle work consistently.',
  billing: 'Set the financial defaults used when your firm creates and manages invoices.',
  experience: 'Control how prospective and existing clients interact with your firm.',
  integrations: 'Connect the external services your firm relies on.',
  security: 'Review the safeguards protecting firm, matter and client information.',
  documents: 'Manage the rules and defaults for the firm document library.',
  audit: 'Review accountability, configuration changes and important firm activity.',
  personal: 'Manage preferences that apply to your own LegalOS account.',
};
function Card({ item, onClick }: { item: SettingItem; onClick: () => void }) {
  const Icon = item.icon;
  return <button type="button" onClick={onClick} className="group flex items-center gap-3 rounded-xl border border-border bg-card p-4 text-left transition hover:border-primary/50 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring">
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground"><Icon size={19}/></span>
    <span className="flex-1"><strong className="block text-sm font-semibold">{item.title}</strong><span className="text-xs leading-5 text-muted-foreground">{item.description}</span></span>
    <ChevronRight size={16} className="shrink-0 text-muted-foreground"/>
  </button>;
}
const categories = [
  {label:'Your workspace',keys:['personal','team']},
  {label:'Firm & clients',keys:['profile','experience','billing','integrations']},
  {label:'Matter management',keys:['practice','documents','workflows']},
  {label:'Security & oversight',keys:['security','audit']},
];
export function FirmOnboarding() {
  const client = useQueryClient(); const create = useServerFn(createFirm);
  const [name,setName] = useState(''); const [email,setEmail] = useState(''); const [phone,setPhone] = useState('');
  const mutation = useMutation({ mutationFn: () => create({ data: { name, email, phone } }), onSuccess: () => client.invalidateQueries({ queryKey: ['workspace'] }) });
  return <><PageHeading eyebrow="FIRM SETUP" title="Create your firm" subtitle="Set up your firm workspace before configuring LegalOS."/><form className="form-stack firm-form max-w-2xl" onSubmit={e=>{e.preventDefault();mutation.mutate();}}><label>Firm name<input required maxLength={200} className="field" value={name} onChange={e=>setName(e.target.value)}/></label><label>Contact email<input type="email" maxLength={254} className="field" value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Phone<input maxLength={50} className="field" value={phone} onChange={e=>setPhone(e.target.value)}/></label>{mutation.error&&<p role="alert">{mutation.error.message}</p>}<div><Button disabled={mutation.isPending||!name.trim()}>{mutation.isPending?'Creating firm…':'Create firm'}</Button></div></form></>;
}
export function FirmSettings() {
  const navigate = useNavigate({from:'/settings'});
  const {panel} = useSearch({from:'/_authenticated/settings'});
  const [edits] = useState(() => new Set<string>());
  useBlocker({
    shouldBlockFn: () => edits.size > 0 && !window.confirm('Leave settings and lose unsaved changes?'),
    enableBeforeUnload: () => edits.size > 0,
  });
  const [search,setSearch] = useState('');
  const { firm, role } = useFirm();
  const owner = role === 'owner';
  const available = groups.flatMap(group=>group.items).filter(item => owner || item.key==='personal');
  const selected = available.find(item=>item.key===panel);
  const active = selected?.key ?? 'overview';
  const heading = useRef<HTMLDivElement>(null);
  useEffect(()=>{
    setSearch('');
    if (active!=='overview' && window.location.hash && document.getElementById(window.location.hash.slice(1))) return;
    heading.current?.focus({preventScroll:true});
    heading.current?.scrollIntoView?.({block:'nearest'});
  },[active,firm?.id]);
  const open = (key:SettingKey) => {
    const label = search.trim() && settingsLabels(key).find(matches);
    const hash = label ? settingsAnchor(key,label) : undefined;
    void navigate({search:key==='overview'?{}:{panel:key}, ...(hash?{hash}:{})});
  };
  const loadConfiguration = useServerFn(getFirmSettings);
  const loadMembers = useServerFn(getMembers);
  const settingsSummary = useQuery({ queryKey: ['firm', firm?.id, 'settings'], queryFn: () => loadConfiguration({ data: { firmId: firm?.id ?? '' } }), enabled: !!firm?.id && role === 'owner', staleTime: 15_000 });
  const memberSummary = useQuery({ queryKey: ['firm', firm?.id, 'members'], queryFn: () => loadMembers({ data: { firmId: firm?.id ?? '' } }), enabled: !!firm?.id && role === 'owner', staleTime: 15_000 });
  const configurationSections = ['branding','practice','workflows','billing','client_experience','security','documents'] as const;
  const configuredCount = configurationSections.filter(section => {
    const value = settingsSummary.data?.[section];
    return !!value && typeof value === 'object' && Object.keys(value as Record<string, unknown>).length > 0;
  }).length;
  const activeMemberCount = (memberSummary.data ?? []).filter(member => member.status === 'active').length;
  if (!firm) return <FirmOnboarding/>;
  const words = search.trim().toLowerCase().split(/\s+/);
  const matches = (text:string) => words.every(word=>text.toLowerCase().includes(word));
  const results = available.flatMap(item=>{
    const fields = settingsLabels(item.key);
    const hit = fields.find(matches);
    return matches([item.title,item.description,...fields].join(' '))
      ? [{...item,description:search.trim() && hit ? hit : item.description}] : [];
  });
  return <SettingsEdits.Provider value={edits}><div className="settings-space mx-auto w-full max-w-5xl space-y-5" key={firm.id}>
    <div ref={heading} tabIndex={-1} className="outline-none">
      {selected && <button className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-primary" onClick={()=>open('overview')}><ChevronRight className="rotate-180" size={15}/>All settings</button>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-semibold tracking-tight">{selected?.title??'Settings'}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{selected?subtitles[active]:firm.name}</p></div>
        {selected && <select aria-label="Switch settings section" className="select-field max-w-full" value={active} onChange={event=>open(event.target.value as SettingKey)}>{available.map(item=><option key={item.key} value={item.key}>{item.title}</option>)}</select>}
      </div>
    </div>
    {active==='overview'?<>
      <div className="rounded-2xl border border-border bg-gradient-to-br from-primary/10 via-card to-card p-4 sm:p-6">
        <label className="flex items-center gap-3 rounded-xl border border-border bg-background px-4 shadow-sm focus-within:ring-2 focus-within:ring-ring"><Search size={18}/>
          <input type="search" className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none" aria-label="Search settings" placeholder={owner?'Search settings':'Search preferences'} value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={event=>{if(event.key==='Enter' && results.length===1 && results[0]) open(results[0].key)}}/>
        </label>
        {owner?<div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <button className="hover:underline" onClick={()=>open('team')}>Active team members · <b>{memberSummary.isError?'Unavailable':memberSummary.data?activeMemberCount:'…'}</b></button>
          <button className="hover:underline" onClick={()=>open('audit')}>Firm configuration · <b>{settingsSummary.isError?'Unavailable':settingsSummary.data?configuredCount+' of 7 sections saved':'…'}</b></button>
        </div>:<p className="mt-3 text-sm text-muted-foreground">Only firm owners can change administration settings.</p>}
      </div>
      {!results.length && <div role="status" className="space-y-3 py-8 text-center"><p>No matching settings.</p><Button variant="outline" onClick={()=>setSearch('')}>Clear search</Button></div>}
      {categories.map(({label,keys})=>{
        const items = keys.flatMap(key=>results.filter(item=>item.key===key));
        return items.length>0 && <section key={label}><h2 className="mb-2 text-sm font-semibold">{label}</h2><div className="grid gap-2 md:grid-cols-2">{items.map(item=><Card key={item.key} item={item} onClick={()=>open(item.key)}/>)}</div></section>
      })}
    </>:<div className="space-y-5" key={active}>
          {active==='profile'&&<FirmProfile/>}{active==='team'&&<TeamAccess/>}{active==='experience'&&<ClientExperience/>}{active==='personal'&&<PersonalSettings/>}{active==='integrations'&&<><div className="rounded-xl border border-border p-5"><h3 className="font-medium">Connected services</h3><p className="mt-1 text-sm text-muted-foreground">Manage external services and authorisations in the integrations directory.</p><Link to="/integrations" className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary">Open integrations <ArrowRight size={14}/></Link></div><div className="rounded-xl border border-border p-5"><h3 className="font-medium">Connection health & sync history</h3><p className="mt-1 text-sm leading-6 text-muted-foreground">No external services are currently connected. The integrations directory identifies planned providers; OAuth consent, per-firm scopes, sync logs, error recovery and disconnect controls must be implemented before any connection can be treated as active.</p></div></>}
          {active==='practice'&&<FirmConfigurationSettings section="practice"/>}
          {active==='workflows'&&<><FirmConfigurationSettings section="workflows"/><FirmRequirementTemplates firmId={firm.id}/></>}
          {active==='billing'&&<><div className="rounded-xl border border-border bg-card p-5"><h3 className="font-medium">Payments workspace</h3><p className="mt-1 text-sm text-muted-foreground">Review issued invoices, recorded payments and outstanding balances.</p><Link to="/payments" className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary">Open payments <ArrowRight size={14}/></Link></div><FirmConfigurationSettings section="billing"/></>}
          {active==='security'&&<FirmConfigurationSettings section="security"/>}
          {active==='documents'&&<><div className="rounded-xl border border-border bg-card p-5"><h3 className="font-medium">Document Centre</h3><p className="mt-1 text-sm text-muted-foreground">Manage the firm’s filed documents, versions, folders and activity.</p><Link to="/documents" className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary">Open Documents <ArrowRight size={14}/></Link></div><FirmConfigurationSettings section="documents"/></>}
          {active==='audit'&&<FirmSettingsHistory/>}
    </div>}
  </div></SettingsEdits.Provider>;
}
function FirmProfile() {
  const {firm}=useFirm();const client=useQueryClient();const save=useServerFn(saveFirm);
  const [name,setName]=useState(firm?.name??'');const [email,setEmail]=useState(firm?.contact_email??'');const [phone,setPhone]=useState(firm?.phone??'');const [address,setAddress]=useState(firm?.address??'');const [saved,setSaved]=useState(false);
  const changed=name.trim()!==(firm?.name??'')||email.trim()!==(firm?.contact_email??'')||phone.trim()!==(firm?.phone??'')||address.trim()!==(firm?.address??'');
  const mutation=useMutation({mutationFn:()=>save({data:{firmId:firm?.id??'',name:name.trim(),email:email.trim(),phone:phone.trim(),address:address.trim()}}),onSuccess:async()=>{setSaved(true);await client.invalidateQueries({queryKey:['workspace']});}});
  useSettingsEdit('identity',changed);
  return <><form className="space-y-5"  onSubmit={e=>{e.preventDefault();setSaved(false);mutation.mutate();}}><div className="rounded-xl border border-border p-5"><SectionHeading title="Firm identity" subtitle="These details identify your firm throughout LegalOS."/><div className="form-stack mt-4"><label>Firm or trading name<input required maxLength={200} className="field" value={name} onChange={e=>{setName(e.target.value);setSaved(false);}}/></label><label>Contact email<input type="email" maxLength={254} className="field" value={email} onChange={e=>{setEmail(e.target.value);setSaved(false);}}/></label><label>Business phone<input maxLength={50} className="field" value={phone} onChange={e=>{setPhone(e.target.value);setSaved(false);}}/></label><label>Business address<textarea maxLength={1000} rows={3} className="field min-h-20" value={address} onChange={e=>{setAddress(e.target.value);setSaved(false);}}/></label></div></div>{mutation.error&&<p role="alert" className="text-sm text-destructive">{mutation.error.message}</p>}{saved&&<p role="status" className="flex items-center gap-2 text-sm text-emerald-700"><Check size={15}/>Firm details saved.</p>}<Button disabled={!changed||mutation.isPending||!name.trim()}>{mutation.isPending?'Saving…':'Save changes'}</Button></form><FirmConfigurationSettings section="branding"/></>;
}
function TeamAccess() {
  const {firm,userId}=useFirm();const client=useQueryClient();const get=useServerFn(getMembers);const getHistory=useServerFn(getMembershipHistory);const add=useServerFn(addMember);const change=useServerFn(changeMember);const id=firm?.id??'';
  const [email,setEmail]=useState('');const [role,setRole]=useState<MemberRole>('staff');const [search,setSearch]=useState('');const [statusFilter,setStatusFilter]=useState('all');const [roleFilter,setRoleFilter]=useState('all');
  const members=useQuery({queryKey:['firm',id,'members'],queryFn:()=>get({data:{firmId:id}}),enabled:!!id});const history=useQuery({queryKey:['firm',id,'membership-history'],queryFn:()=>getHistory({data:{firmId:id}}),enabled:!!id});const rows=members.data??[];
  const refresh=async()=>{await client.invalidateQueries({queryKey:['firm',id,'members']});await client.invalidateQueries({queryKey:['firm',id,'membership-history']});await client.invalidateQueries({queryKey:['workspace']});};
  const addMutation=useMutation({mutationFn:()=>add({data:{firmId:id,email:email.trim(),role}}),onSuccess:async()=>{setEmail('');await refresh();}});
  const changeMutation=useMutation({mutationFn:(data:{firmId:string;id:string;role:MemberRole;status:MemberStatus})=>change({data}),onSuccess:refresh});
  const visible=rows.filter(m=>[m.full_name??'',m.email??'',m.role,m.status].join(' ').toLowerCase().includes(search.trim().toLowerCase())&&(statusFilter==='all'||m.status===statusFilter)&&(roleFilter==='all'||m.role===roleFilter));
  return <div className="space-y-5"><div className="grid grid-cols-2 gap-3 sm:grid-cols-5">{[['Team members',rows.length],['Active',rows.filter(m=>m.status==='active').length],['Active owners',rows.filter(m=>m.status==='active'&&m.role==='owner').length],['Suspended',rows.filter(m=>m.status==='suspended').length],['Revoked',rows.filter(m=>m.status==='revoked').length]].map(([label,value])=><div key={label} className="rounded-xl border border-border p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p></div>)}</div>
    <details><summary className="cursor-pointer py-2 text-sm font-medium">Role guide</summary>    <section className="rounded-xl border border-border p-5"><SectionHeading title="Role guide" subtitle="The current firm roles are deliberately simple. A role applies across the firm; matter-specific ethical walls remain separate access controls."/><div className="mt-4 grid gap-3 md:grid-cols-3"><div className="rounded-lg bg-muted/40 p-4"><strong className="text-sm">Firm owner</strong><p className="mt-2 text-xs leading-5 text-muted-foreground">Firm administration, membership management and access to owner-level settings.</p></div><div className="rounded-lg bg-muted/40 p-4"><strong className="text-sm">Solicitor</strong><p className="mt-2 text-xs leading-5 text-muted-foreground">Legal practitioner role for working with firm matters and client records within assigned access.</p></div><div className="rounded-lg bg-muted/40 p-4"><strong className="text-sm">Staff</strong><p className="mt-2 text-xs leading-5 text-muted-foreground">Operational support role. This label alone does not define a granular permission set yet.</p></div></div><p className="mt-3 text-xs leading-5 text-muted-foreground">Important: these are the existing role labels, not a configurable permissions matrix. Server-side authorisation and matter restrictions remain the source of access decisions.</p></section></details>
    <div className="rounded-xl border border-border p-5"><SectionHeading title="Add a team member" subtitle="Add an existing LegalOS user to this firm."/><form className="mt-4 flex flex-col gap-3 sm:flex-row" onSubmit={e=>{e.preventDefault();if(role==='owner'&&!window.confirm('Add this person as a firm owner? Owners can view firm administration and manage memberships.'))return;addMutation.mutate();}}> <input type="email" required maxLength={254} className="field min-w-0 flex-1" aria-label="Member email" placeholder="name@firm.com" value={email} onChange={e=>setEmail(e.target.value)}/><select className="select-field" aria-label="New member role" value={role} onChange={e=>setRole(e.target.value as MemberRole)}><option value="staff">Staff</option><option value="solicitor">Solicitor</option><option value="owner">Firm owner</option></select><Button disabled={addMutation.isPending||!email.trim()}>{addMutation.isPending?'Adding…':'Add member'}</Button></form><p className="mt-2 text-xs text-muted-foreground">This adds an existing LegalOS account to the firm. It does not send an email invitation; invitation and account-registration workflows are not connected yet.</p>{addMutation.error&&<p role="alert" className="mt-3 text-sm text-destructive">{addMutation.error.message}</p>}</div>
    <div className="rounded-xl border border-border p-5"><SectionHeading title="Firm membership" subtitle="Manage the current role and membership status of each person."/><div className="my-4 flex flex-col gap-3 sm:flex-row"><div className="relative min-w-0 flex-1"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><input className="field pl-9" aria-label="Search team members" placeholder="Search name, email or role…" value={search} onChange={e=>setSearch(e.target.value)}/></div><select className="select-field" aria-label="Filter membership status" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="all">All memberships</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="revoked">Revoked</option></select><select className="select-field" aria-label="Filter team role" value={roleFilter} onChange={e=>setRoleFilter(e.target.value)}><option value="all">All roles</option><option value="owner">Firm owners</option><option value="solicitor">Solicitors</option><option value="staff">Staff</option></select></div>
    {members.isPending?<p role="status" className="py-5 text-sm text-muted-foreground">Loading team members…</p>:members.error?<p role="alert" className="py-5 text-sm text-destructive">{members.error.message}</p>:<div className="overflow-x-auto"><table className="data-table membership-grid min-w-[640px]"><thead><tr><th>Team member</th><th>Role</th><th>Membership</th><th>Added</th></tr></thead><tbody>{visible.map(m=>{const isLastActiveOwner=m.role==='owner'&&m.status==='active'&&rows.filter(member=>member.role==='owner'&&member.status==='active').length===1;return <tr key={m.id}><td><div className="table-name">{m.user_id===userId?'You':m.full_name||'Member profile unavailable'}</div><div className="table-subtext">{m.email||'Email not available'}</div></td><td data-label="Role"><select aria-label={`Role for ${m.full_name||m.email||'member'}`} className="select-field" value={m.role} disabled={m.user_id===userId||changeMutation.isPending||isLastActiveOwner} title={isLastActiveOwner?'A firm must retain at least one active owner.':undefined} onChange={e=>{const next=e.target.value as MemberRole;if(next==='owner'&&!window.confirm('Promote this member to firm owner? Owners can manage firm settings and memberships.'))return;changeMutation.mutate({firmId:id,id:m.id,role:next,status:m.status});}}><option value="owner">Firm owner</option><option value="solicitor">Solicitor</option><option value="staff">Staff</option></select></td><td data-label="Status"><select aria-label={`Status for ${m.full_name||m.email||'member'}`} className="select-field" value={m.status} disabled={m.user_id===userId||changeMutation.isPending||isLastActiveOwner} title={isLastActiveOwner?'A firm must retain at least one active owner.':undefined} onChange={e=>{const next=e.target.value as MemberStatus;if((next==='suspended'||next==='revoked')&&!window.confirm(next==='revoked'?'Revoke this person’s firm membership? They will lose access to this firm.':'Suspend this person’s firm membership? They will lose access until reactivated.'))return;changeMutation.mutate({firmId:id,id:m.id,role:m.role,status:next});}}><option value="active">Active</option><option value="suspended">Suspended</option><option value="revoked">Revoked</option></select></td><td data-label="Added" className="mono">{m.created_at?new Date(m.created_at).toLocaleDateString('en-AU',{day:'2-digit',month:'short',year:'numeric'}):'—'}</td></tr>;})}</tbody></table>{!visible.length&&<p className="py-8 text-center text-sm text-muted-foreground">No team members match these filters.</p>}<p className="mt-3 text-xs text-muted-foreground">Showing {visible.length} of {rows.length} memberships.</p></div>}{changeMutation.error&&<p role="alert" className="mt-3 text-sm text-destructive">{changeMutation.error.message}</p>}</div>
    <section className="rounded-xl border border-border p-5"><SectionHeading title="Recent membership activity" subtitle="Owner-only history of membership additions, role changes and access-status changes."/><div className="mt-4 divide-y divide-border">{history.isPending?<p role="status" className="py-4 text-sm text-muted-foreground">Loading membership history…</p>:history.error?<p role="alert" className="py-4 text-sm text-destructive">{history.error.message}</p>:history.data?.length?history.data.map(event=><div key={event.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><p className="text-sm font-medium">{event.action_label} · {event.target_name}</p><p className="text-xs text-muted-foreground">{event.summary} · by {event.actor_name}</p></div><time className="shrink-0 text-xs text-muted-foreground" dateTime={event.created_at}>{new Date(event.created_at).toLocaleString('en-AU',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})}</time></div>):<p className="py-4 text-sm text-muted-foreground">No membership activity has been recorded yet.</p>}</div><p className="mt-3 text-xs text-muted-foreground">Showing up to 30 recent events. This is an audit view, not an invitation or sign-in history.</p></section>
    <details><summary className="cursor-pointer py-2 text-sm font-medium">Membership safeguards</summary>    <section className="rounded-xl border border-border p-5"><SectionHeading title="Membership safeguards" subtitle="Actions that change access should be deliberate and reviewable."/><ul className="mt-3 list-disc space-y-2 pl-5 text-xs leading-5 text-muted-foreground"><li>Your own membership cannot be changed from this screen. The last active firm owner cannot be demoted or suspended.</li><li>Promoting someone to owner or adding a new owner requires confirmation.</li><li>Suspending or revoking a member requires confirmation and removes their active firm access.</li><li>Revoked membership is retained as a record rather than silently deleted.</li></ul></section></details>
    <details><summary className="cursor-pointer py-2 text-sm font-medium">Access boundaries</summary>    <section className="rounded-xl border border-border p-5"><SectionHeading title="Access boundaries" subtitle="Understand the current firm roles and the separate controls that protect restricted matters."/><div className="mt-4 grid gap-3 md:grid-cols-3"><div className="rounded-lg bg-muted/40 p-4"><strong className="text-sm">Owner</strong><p className="mt-2 text-xs leading-5 text-muted-foreground">Can administer firm settings and manage firm membership. High-impact membership changes require confirmation and the final active owner is protected.</p></div><div className="rounded-lg bg-muted/40 p-4"><strong className="text-sm">Solicitor</strong><p className="mt-2 text-xs leading-5 text-muted-foreground">Legal practitioner role for working with matters and client records, subject to the firm’s server-enforced access boundaries.</p></div><div className="rounded-lg bg-muted/40 p-4"><strong className="text-sm">Staff</strong><p className="mt-2 text-xs leading-5 text-muted-foreground">Operational support role. Access to restricted matter information remains subject to separate matter-level controls.</p></div></div><div className="mt-4 rounded-lg border border-border p-4"><p className="text-sm font-medium">Granular permissions are not enabled</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Custom roles, delegated administrators and per-feature permission presets are not yet available. Restricted matters use separate ethical-wall and explicit-access controls. Never use a broad firm role as a substitute for a matter-specific access decision.</p></div></section></details>
  </div>;
}
function ClientExperience() {
  return <div className="space-y-5"><div className="rounded-xl border border-border bg-card p-5"><IntakeSettings/></div><FirmConfigurationSettings section="client_experience"/><p className="text-sm text-muted-foreground">Reputation & reviews · No review service connected.</p></div>;
}

type PersonalPreferenceState = {
  theme: 'system' | 'light' | 'dark';
  accent: 'terracotta' | 'slate' | 'forest' | 'ocean' | 'custom';
  paletteMode: 'colour' | 'monochrome';
  accentIntensity: number;
  customThemes: { id: string; name: string; color: string }[];
  customThemeId: string | null;
  density: 'comfortable' | 'compact';
  timezone: string;
  weekStart: 'monday' | 'sunday';
  calendarView: 'day' | 'week' | 'month' | 'agenda';
  dateFormat: 'dd/mm/yyyy' | 'yyyy-mm-dd' | 'mm/dd/yyyy';
  notifications: { tasks: boolean; court: boolean; enquiries: boolean; billing: boolean; documents: boolean };
  reducedMotion: boolean;
  highContrast: boolean;
};
const defaultPersonalPreferences: PersonalPreferenceState = {
  theme: 'system', accent: 'forest', paletteMode: 'colour', accentIntensity: 55, customThemes: [], customThemeId: null, density: 'comfortable', timezone: 'Australia/Sydney',
  weekStart: 'monday', calendarView: 'week', dateFormat: 'dd/mm/yyyy',
  notifications: { tasks: true, court: true, enquiries: true, billing: true, documents: true },
  reducedMotion: false,
  highContrast: false,
};
export function PersonalSettings() {
  const { profile, userId } = useFirm();
  const client = useQueryClient();
  const saveProfile = useServerFn(updateProfile);
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [profileSaved, setProfileSaved] = useState(false);
  useEffect(() => { setFullName(profile?.full_name ?? ''); }, [profile?.full_name]);
  const profileMutation = useMutation({
    mutationFn: () => saveProfile({ data: { fullName: fullName.trim() } }),
    onSuccess: async () => {
      setProfileSaved(true);
      await client.invalidateQueries({ queryKey: ['workspace'] });
    },
  });
  const [preferences, setPreferences] = useState<PersonalPreferenceState>(defaultPersonalPreferences);
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [savedPreferencesSnapshot, setSavedPreferencesSnapshot] = useState('');
  const storageKey = `legalos-preferences:${userId ?? 'local'}`;
  const getPreferences = useServerFn(getUserPreferences);
  const savePreferences = useServerFn(saveUserPreferences);
  const preferencesQuery = useQuery({
    queryKey: ['user-preferences', userId],
    queryFn: () => getPreferences(),
    enabled: !!userId,
  });
  const preferencesMutation = useMutation({
    scope: { id: `personal-preferences:${userId}` },
    mutationFn: (value: PersonalPreferenceState) => savePreferences({ data: value }),
    onSuccess: (_result, value) => { setSaved(true); setSaveError(false); setSavedPreferencesSnapshot(JSON.stringify(value)); client.setQueryData(['user-preferences', userId], value); },
    onError: () => { setSaved(false); setSaveError(true); },
  });
  useEffect(() => {
    // A successful earlier save updates the query cache while the user may
    // already be editing a newer draft. Only hydrate a clean form.
    if (loaded && JSON.stringify(preferences) !== savedPreferencesSnapshot) return;
    if (!userId || (!preferencesQuery.isSuccess && !preferencesQuery.isError)) return;
    let next: PersonalPreferenceState = defaultPersonalPreferences;
    if (preferencesQuery.data) {
      next = preferencesQuery.data;
    } else {
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<PersonalPreferenceState>;
          const storedTheme = localStorage.getItem('legalos-theme');
          next = {
            ...defaultPersonalPreferences, ...parsed,
            theme: storedTheme === 'system' || storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : parsed.theme === 'light' || parsed.theme === 'dark' ? parsed.theme : 'system',
            accent: parsed.accent === 'slate' || parsed.accent === 'forest' || parsed.accent === 'ocean' || parsed.accent === 'custom' ? parsed.accent : 'terracotta',
            paletteMode: parsed.paletteMode === 'monochrome' ? 'monochrome' : 'colour',
            accentIntensity: typeof parsed.accentIntensity === 'number' && Number.isFinite(parsed.accentIntensity) ? Math.min(100, Math.max(0, parsed.accentIntensity)) : 55,
            customThemes: Array.isArray(parsed.customThemes) ? parsed.customThemes.filter((theme): theme is { id: string; name: string; color: string } => !!theme && typeof theme.id === 'string' && typeof theme.name === 'string' && typeof theme.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(theme.color)) : [],
            customThemeId: typeof parsed.customThemeId === 'string' ? parsed.customThemeId : null,
            density: parsed.density === 'compact' ? 'compact' : 'comfortable',
            weekStart: parsed.weekStart === 'sunday' ? 'sunday' : 'monday',
            calendarView: parsed.calendarView === 'day' || parsed.calendarView === 'month' || parsed.calendarView === 'agenda' ? parsed.calendarView : 'week',
            dateFormat: parsed.dateFormat === 'yyyy-mm-dd' || parsed.dateFormat === 'mm/dd/yyyy' ? parsed.dateFormat : 'dd/mm/yyyy',
            reducedMotion: typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : false,
            highContrast: typeof parsed.highContrast === 'boolean' ? parsed.highContrast : false,
            notifications: {
              tasks: typeof parsed.notifications?.tasks === 'boolean' ? parsed.notifications.tasks : true,
              court: typeof parsed.notifications?.court === 'boolean' ? parsed.notifications.court : true,
              enquiries: typeof parsed.notifications?.enquiries === 'boolean' ? parsed.notifications.enquiries : true,
              billing: typeof parsed.notifications?.billing === 'boolean' ? parsed.notifications.billing : true,
              documents: typeof parsed.notifications?.documents === 'boolean' ? parsed.notifications.documents : true,
            },
          };
        } else {
          const storedTheme = localStorage.getItem('legalos-theme');
          next = { ...defaultPersonalPreferences, theme: storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : 'system' };
        }
      } catch {
        next = defaultPersonalPreferences;
      }
    }
    if (!loaded || JSON.stringify(next) !== savedPreferencesSnapshot) setPreferences(next);
    setSavedPreferencesSnapshot(JSON.stringify(next));
    setLoaded(true);
    if (preferencesQuery.isError) setSaveError(true);
  }, [userId, preferencesQuery.isSuccess, preferencesQuery.isError, preferencesQuery.data, storageKey, loaded, preferences, savedPreferencesSnapshot]);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(preferences));
      localStorage.setItem('legalos-theme', preferences.theme);
    } catch { /* The database remains the primary preference store. */ }
  }, [loaded, preferences, storageKey]);
  const persistPreferences = preferencesMutation.mutate;
  const savingPreferences = preferencesMutation.isPending;
  useEffect(() => {
    if (!loaded || !userId || savingPreferences || saveError || JSON.stringify(preferences) === savedPreferencesSnapshot) return;
    const timeout = window.setTimeout(() => persistPreferences(preferences), 500);
    return () => window.clearTimeout(timeout);
  }, [loaded, userId, preferences, savedPreferencesSnapshot, savingPreferences, saveError, persistPreferences]);
  useEffect(() => {
    if (!loaded) return;
    const apply = (dark: boolean) => {
      document.documentElement.classList.toggle('dark', dark);
      window.dispatchEvent(new CustomEvent('legalos-theme-change', { detail: { dark, source: 'settings' } }));
    };
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => apply(preferences.theme === 'dark' || (preferences.theme === 'system' && media.matches));
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [loaded, preferences.theme]);
  useEffect(() => {
    const syncFromHeader = (event: Event) => {
      const detail = (event as CustomEvent<{ dark?: boolean; source?: string }>).detail;
      if (detail?.source === 'workspace' && typeof detail.dark === 'boolean') {
        setPreferences(current => ({ ...current, theme: detail.dark ? 'dark' : 'light' }));
      }
    };
    window.addEventListener('legalos-theme-change', syncFromHeader);
    return () => window.removeEventListener('legalos-theme-change', syncFromHeader);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    document.documentElement.dataset['accent'] = preferences.accent;
    document.documentElement.dataset['paletteMode'] = preferences.paletteMode;
    document.documentElement.style.setProperty('--palette-intensity', `${preferences.accentIntensity}%`);
    const selectedCustomTheme = preferences.customThemes.find(theme => theme.id === preferences.customThemeId);
    if (preferences.accent === 'custom' && selectedCustomTheme) document.documentElement.style.setProperty('--custom-theme-color', selectedCustomTheme.color);
    else document.documentElement.style.removeProperty('--custom-theme-color');
    document.documentElement.dataset['density'] = preferences.density;
    document.documentElement.classList.toggle('reduce-motion', preferences.reducedMotion);
    document.documentElement.classList.toggle('high-contrast', preferences.highContrast);
  }, [loaded, preferences.accent, preferences.paletteMode, preferences.accentIntensity, preferences.customThemes, preferences.customThemeId, preferences.density, preferences.reducedMotion, preferences.highContrast]);
  const update = <K extends keyof PersonalPreferenceState>(key: K, value: PersonalPreferenceState[K]) => {
    setPreferences(current => ({ ...current, [key]: value }));
    setSaved(false);
    setSaveError(false);
  };
  const [customThemeName, setCustomThemeName] = useState('');
  const [customThemeColor, setCustomThemeColor] = useState('#47765e');
  const [editingCustomThemeId, setEditingCustomThemeId] = useState<string | null>(null);
  const saveCustomTheme = () => {
    const name = customThemeName.trim();
    if (!name || !/^#[0-9a-fA-F]{6}$/.test(customThemeColor)) return;
    const id = editingCustomThemeId ?? crypto.randomUUID();
    const theme = { id, name, color: customThemeColor.toLowerCase() };
    setPreferences(current => ({ ...current, accent: 'custom', customThemeId: id, customThemes: editingCustomThemeId ? current.customThemes.map(item => item.id === id ? theme : item) : [...current.customThemes, theme] }));
    setCustomThemeName(''); setEditingCustomThemeId(null); setSaved(false); setSaveError(false);
  };
  const editCustomTheme = (theme: PersonalPreferenceState['customThemes'][number]) => { setEditingCustomThemeId(theme.id); setCustomThemeName(theme.name); setCustomThemeColor(theme.color); };
  const deleteCustomTheme = (id: string) => setPreferences(current => { const customThemes = current.customThemes.filter(theme => theme.id !== id); return { ...current, customThemes, ...(current.customThemeId === id ? { accent: 'forest' as const, customThemeId: null } : {}) }; });
  const toggleNotification = (key: keyof PersonalPreferenceState['notifications'], checked: boolean) => {
    setPreferences(current => ({ ...current, notifications: { ...current.notifications, [key]: checked } }));
    setSaved(false);
    setSaveError(false);
  };
  useSettingsEdit('preferences', loaded && JSON.stringify(preferences)!==savedPreferencesSnapshot);
  useSettingsEdit('name',fullName.trim()!==(profile?.full_name??''));
  const initials = (profile?.full_name || profile?.email || 'LegalOS').split(/[\\s@._-]+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase()).join('');
  return <div className="space-y-5">
    <nav aria-label="Personal preferences" className="flex flex-wrap gap-2">{['Account','Appearance','Calendar','Notifications'].map(key=><Button variant="outline" size="sm" key={key} onClick={()=>{const target=document.getElementById('preferences-'+key);target?.focus();target?.scrollIntoView?.({block:'start'})}}>{key}</Button>)}</nav>
    <section id="preferences-Account" tabIndex={-1} className="rounded-xl border border-border p-5">
      <SectionHeading title="Your account" subtitle="Your signed-in identity. Firm membership and permissions are managed separately by a firm owner."/>
      <div className="mt-4 flex items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-primary">{initials || 'U'}</span>
        <div className="min-w-0"><p className="font-medium">{profile?.full_name || 'Name not set'}</p><p className="text-sm text-muted-foreground">{profile?.email || 'Email unavailable'}</p></div>
      </div>
      <form className="mt-5 max-w-xl space-y-3" onSubmit={event => { event.preventDefault(); setProfileSaved(false); profileMutation.mutate(); }}>
        <label className="block text-sm font-medium">Display name<input className="field mt-1" required maxLength={120} value={fullName} onChange={event => { setFullName(event.target.value); setProfileSaved(false); }} /></label>
        <label className="block text-sm font-medium">Account email<input className="field mt-1" value={profile?.email ?? ''} readOnly aria-readonly="true" /></label>
        <div className="flex flex-wrap items-center gap-3"><Button type="submit" size="sm" disabled={profileMutation.isPending || !fullName.trim() || fullName.trim() === (profile?.full_name ?? '')}>{profileMutation.isPending ? 'Saving…' : 'Save profile'}</Button>{profileSaved && <span role="status" className="text-xs text-muted-foreground">Profile updated.</span>}</div>
        {profileMutation.error && <p role="alert" className="text-sm text-destructive">{profileMutation.error.message}</p>}
      </form>
      <p className="mt-4 text-xs leading-5 text-muted-foreground">Your display name is saved to your authenticated LegalOS profile and follows you between firms. Email changes must be completed through the account authentication provider; professional signatures and qualifications will be added separately.</p>
    </section>
    <fieldset className="min-w-0 space-y-5" disabled={!loaded}>
    <legend className="sr-only">Personal preferences</legend>
    <section id="preferences-Appearance" tabIndex={-1} className="rounded-xl border border-border p-5">
      <SectionHeading title="Appearance & personalisation" subtitle="These preferences follow your account across browsers and devices. They do not change other members' workspaces."/>
      <div className="settings-preference-row"><div><h3>Colour theme</h3><p>Follow your device setting or choose a fixed theme.</p></div><div className="flex flex-wrap gap-2">{(['system','light','dark'] as const).map(value=><Button key={value} type="button" size="sm" variant={preferences.theme===value?'default':'outline'} onClick={()=>update('theme',value)}>{value==='system'?'System':value==='light'?<><Sun size={14}/>Light</>:<><Moon size={14}/>Dark</>}</Button>)}</div></div>
      <div className="settings-preference-row"><div><h3>Colour palette</h3><p>Choose a complete workspace colour family. Background tints, accents, gradients, chart fills and atmospheric highlights follow your selection.</p></div><div className="flex flex-wrap gap-2">{([{key:'terracotta',label:'Terracotta',color:'#a65e3c'},{key:'slate',label:'Slate',color:'#64748b'},{key:'forest',label:'Forest',color:'#47765e'},{key:'ocean',label:'Ocean',color:'#397c9a'}] as const).map(option=><button key={option.key} type="button" aria-pressed={preferences.accent===option.key} aria-label={option.label} title={option.label} onClick={()=>{update('accent',option.key);update('customThemeId',null);}} className="settings-accent-choice" data-selected={preferences.accent===option.key}><span style={{backgroundColor:option.color}}/><small>{option.label}</small></button>)}<button type="button" aria-pressed={preferences.accent==='custom'} onClick={()=>update('accent','custom')} className="settings-accent-choice" data-selected={preferences.accent==='custom'}><span className="grid place-items-center text-sm" style={{background:'conic-gradient(from 20deg,#d97757,#d9b44a,#68a77a,#5797c2,#9b78c8,#d97757)'}}>✦</span><small>Custom</small></button></div></div>
      <div className="settings-preference-row"><div><h3>Palette style</h3><p>Use your selected colour family, or switch to a clean black-and-white interface.</p></div><div className="flex gap-2"><Button type="button" size="sm" variant={preferences.paletteMode==='colour'?'default':'outline'} aria-pressed={preferences.paletteMode==='colour'} onClick={()=>update('paletteMode','colour')}>Colour</Button><Button type="button" size="sm" variant={preferences.paletteMode==='monochrome'?'default':'outline'} aria-pressed={preferences.paletteMode==='monochrome'} onClick={()=>update('paletteMode','monochrome')}>Monochrome</Button></div></div>
      <div className="settings-preference-row"><div><h3>Colour intensity</h3><p>Adjust how strongly the selected palette influences surfaces, borders and highlights. Lower values create a softer, more neutral look.</p></div><div className="w-full max-w-sm space-y-2"><div className="flex items-center justify-between text-xs text-muted-foreground"><span>Subtle</span><strong className="text-foreground tabular-nums">{preferences.accentIntensity}%</strong><span>Strong</span></div><input aria-label="Palette colour intensity" type="range" min="0" max="100" step="5" value={preferences.accentIntensity} onChange={event=>update('accentIntensity',Number(event.target.value))} className="w-full accent-primary" disabled={preferences.paletteMode==='monochrome'}/><p className="text-[11px] text-muted-foreground">{preferences.paletteMode==='monochrome'?'Intensity is paused while monochrome is active.':'Adjusts the colour influence without changing your saved palette.'}</p></div></div>
      <div className="mt-4 rounded-lg border border-border bg-muted/20 p-4 space-y-3"><div><h3 className="text-sm font-medium">Create your own palette</h3><p className="mt-1 text-xs text-muted-foreground">Choose a base colour and give this palette a name. LegalOS builds coordinated light and dark shades around it.</p></div><div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_110px_auto] sm:items-end"><label className="form-stack text-sm">Palette name<input className="field w-full" maxLength={40} placeholder="e.g. Midnight teal" value={customThemeName} onChange={event=>setCustomThemeName(event.target.value)}/></label><label className="form-stack text-sm">Base colour<input aria-label="Custom palette colour" type="color" className="field h-10 w-full p-1" value={customThemeColor} onChange={event=>setCustomThemeColor(event.target.value)}/></label><Button type="button" size="sm" disabled={!customThemeName.trim()} onClick={saveCustomTheme}>{editingCustomThemeId?'Update palette':'Save palette'}</Button></div>{editingCustomThemeId&&<Button type="button" size="sm" variant="ghost" onClick={()=>{setEditingCustomThemeId(null);setCustomThemeName('');}}>Cancel editing</Button>}{preferences.customThemes.length>0&&<div className="border-t border-border pt-3"><p className="mb-2 text-xs font-medium text-muted-foreground">Your saved palettes</p><div className="flex flex-wrap gap-2">{preferences.customThemes.map(theme=><div key={theme.id} className="flex items-center gap-1 rounded-lg border border-border p-1" data-selected={preferences.customThemeId===theme.id}><button type="button" onClick={()=>{setPreferences(current=>({...current,accent:'custom',customThemeId:theme.id}));setSaved(false);}} aria-pressed={preferences.accent==='custom'&&preferences.customThemeId===theme.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs"><span className="size-4 rounded-full border border-border" style={{backgroundColor:theme.color}}/><span>{theme.name}</span></button><Button type="button" size="icon" variant="ghost" title={`Edit ${theme.name}`} aria-label={`Edit ${theme.name}`} onClick={()=>editCustomTheme(theme)}><Settings2 size={13}/></Button><Button type="button" size="icon" variant="ghost" title={`Delete ${theme.name}`} aria-label={`Delete ${theme.name}`} onClick={()=>deleteCustomTheme(theme.id)}><span aria-hidden="true">×</span></Button></div>)}</div></div>}</div>
      <div className="settings-preference-row"><div><h3>Interface density</h3><p>Choose more breathing room or fit more information on screen.</p></div><div className="flex gap-2">{(['comfortable','compact'] as const).map(value=><Button key={value} type="button" size="sm" variant={preferences.density===value?'default':'outline'} onClick={()=>update('density',value)}>{value==='comfortable'?'Comfortable':'Compact'}</Button>)}</div></div>
      <div className="settings-preference-row"><div><h3>Reduce motion</h3><p>Limit interface animations and transitions to reduce visual movement.</p></div><Button type="button" size="sm" variant={preferences.reducedMotion?'default':'outline'} aria-pressed={preferences.reducedMotion} onClick={()=>update('reducedMotion',!preferences.reducedMotion)}>{preferences.reducedMotion?'On':'Off'}</Button></div>
      <div className="settings-preference-row"><div><h3>Higher contrast</h3><p>Strengthen text, borders and keyboard focus visibility throughout LegalOS.</p></div><Button type="button" size="sm" variant={preferences.highContrast?'default':'outline'} aria-pressed={preferences.highContrast} onClick={()=>update('highContrast',!preferences.highContrast)}>{preferences.highContrast?'On':'Off'}</Button></div>
    </section>
    <section id="preferences-Calendar" tabIndex={-1} className="rounded-xl border border-border p-5">
      <SectionHeading title="Regional & calendar preferences" subtitle="Use consistent dates and working-week conventions throughout your own workspace."/>
      <div className="grid gap-4 pt-2 sm:grid-cols-2">
        <label className="form-stack text-sm">Timezone<select className="select-field w-full" value={preferences.timezone} onChange={event=>update('timezone',event.target.value)}><option value="Australia/Sydney">Australia — Sydney / Melbourne</option><option value="Australia/Brisbane">Australia — Brisbane</option><option value="Australia/Adelaide">Australia — Adelaide</option><option value="Australia/Perth">Australia — Perth</option><option value="Pacific/Auckland">New Zealand — Auckland</option><option value="UTC">UTC</option><option value="Europe/London">United Kingdom — London</option><option value="America/New_York">United States — New York</option><option value="America/Los_Angeles">United States — Los Angeles</option></select></label>
        <label className="form-stack text-sm">Date format<select className="select-field w-full" value={preferences.dateFormat} onChange={event=>update('dateFormat',event.target.value as PersonalPreferenceState['dateFormat'])}><option value="dd/mm/yyyy">DD/MM/YYYY (Australia)</option><option value="yyyy-mm-dd">YYYY-MM-DD (ISO)</option><option value="mm/dd/yyyy">MM/DD/YYYY (United States)</option></select></label>
        <label className="form-stack text-sm">Week starts on<select className="select-field w-full" value={preferences.weekStart} onChange={event=>update('weekStart',event.target.value as PersonalPreferenceState['weekStart'])}><option value="monday">Monday</option><option value="sunday">Sunday</option></select></label>
        <label className="form-stack text-sm">Default calendar view<select className="select-field w-full" value={preferences.calendarView} onChange={event=>update('calendarView',event.target.value as PersonalPreferenceState['calendarView'])}><option value="week">Week</option><option value="month">Month</option><option value="day">Day</option><option value="agenda">Agenda</option></select></label>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Calendar now uses your selected week start and default view. Your time zone applies to task deadlines, calendars, consultations, the communications register and custody records. Some other timestamps still use your device settings.</p>
    </section>
    <section id="preferences-Notifications" tabIndex={-1} className="rounded-xl border border-border p-5">
      <SectionHeading title="Notification preferences" subtitle="Choose what appears in the notification bell. Your dashboard stays unchanged."/>
      <div className="divide-y divide-border">{([{key:'tasks',label:'Tasks & deadlines',description:'Overdue tasks'},{key:'court',label:'Court dates',description:'Past dates awaiting outcomes'},{key:'enquiries',label:'Client enquiries',description:'New enquiries and follow-up reminders'},{key:'billing',label:'Billing & payments',description:'Overdue invoices where you have billing access'},{key:'documents',label:'Documents',description:'Number of accessible documents added in the last 24 hours'}] as const).map(item=><label key={item.key} className="flex items-center justify-between gap-4 py-3"><span><strong className="block text-sm font-medium">{item.label}</strong><small className="text-xs text-muted-foreground">{item.description}</small></span><input type="checkbox" checked={preferences.notifications[item.key]} onChange={event=>toggleNotification(item.key,event.target.checked)} aria-label={item.label}/></label>)}</div>
      <div className="mt-4 rounded-lg bg-muted/50 p-3 text-xs leading-5 text-muted-foreground">The badge counts overdue work, unresolved court dates and new enquiries. Email, browser push, SMS, quiet hours and scheduled delivery are not connected yet.</div>
    </section>
      <div className="sticky bottom-2 z-10 rounded-xl border border-border bg-card p-3 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-xs text-muted-foreground">{!loaded?'Loading preferences…':preferencesMutation.isPending?'Saving your preferences…':saveError?'Preferences could not be loaded or saved to your account. Choose Retry sync to try again.':saved && JSON.stringify(preferences) === savedPreferencesSnapshot?'Preferences saved to your account.':JSON.stringify(preferences)===savedPreferencesSnapshot?'All preferences are saved.':'Saving your preferences shortly…'} Changes are personal and do not alter other members' workspaces.</p>
        {saveError && <Button type="button" size="sm" variant="outline" disabled={preferencesMutation.isPending || preferencesQuery.isFetching} onClick={() => {
          if (JSON.stringify(preferences) === savedPreferencesSnapshot) void preferencesQuery.refetch().then(result => setSaveError(result.isError));
          else persistPreferences(preferences);
        }}>Retry sync</Button>}
        <Button type="button" size="sm" variant="outline" disabled={preferencesMutation.isPending || JSON.stringify(preferences) === JSON.stringify(defaultPersonalPreferences)} onClick={() => { if(!window.confirm('Restore personal defaults and remove custom themes?')) return; setPreferences(defaultPersonalPreferences); setSaved(false); setSaveError(false); }}>Restore personal defaults</Button>
      </div>
    </fieldset>
  </div>;
}
