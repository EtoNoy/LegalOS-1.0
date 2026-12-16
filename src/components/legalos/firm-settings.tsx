import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Activity, ArrowRight, Bell, BriefcaseBusiness, Building2, Check, ChevronRight, CreditCard, FileText, Fingerprint, LockKeyhole, Moon, Plug, Search, Settings2, ShieldCheck, SlidersHorizontal, Star, Sun, Users, Workflow } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { addMember, changeMember, createFirm, getMembers, getMembershipHistory, saveFirm, updateProfile } from '@/lib/legalos/firm.functions';
import { useFirm } from './firm-context';
import { IntakeSettings } from './intake-settings';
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
    { key: 'workflows', title: 'Workflows & automation', description: 'Task templates, triggers and approvals', icon: Workflow },
    { key: 'billing', title: 'Billing & finance', description: 'Invoice defaults, payment terms and tax', icon: CreditCard },
    { key: 'experience', title: 'Client experience', description: 'Enquiries, communications and reviews', icon: Star },
    { key: 'integrations', title: 'Integrations', description: 'Connected services and synchronisation', icon: Plug },
    { key: 'security', title: 'Security & privacy', description: 'Authentication, permissions and safeguards', icon: ShieldCheck },
    { key: 'documents', title: 'Documents & data', description: 'Document defaults, retention and recovery', icon: FileText },
    { key: 'audit', title: 'Audit & compliance', description: 'Configuration history and oversight', icon: Activity },
  ] },
  { label: 'Personal', items: [{ key: 'personal', title: 'My preferences', description: 'Your profile, appearance and notifications', icon: SlidersHorizontal }] },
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
function Placeholder({ title, description, next }: { title: string; description: string; next: string }) {
  return <div className="rounded-xl border border-dashed border-border bg-muted/20 p-5"><h3 className="font-medium">{title}</h3><p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p><p className="mt-3 text-xs text-muted-foreground">Planned capability · {next}</p></div>;
}
function Card({ item, onClick }: { item: SettingItem; onClick: () => void }) {
  const Icon = item.icon;
  return <button type="button" onClick={onClick} className="flex min-h-32 flex-col rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><div className="flex items-center justify-between"><span className="flex size-9 items-center justify-center rounded-lg bg-muted"><Icon size={17}/></span><ChevronRight size={15} className="text-muted-foreground"/></div><strong className="mt-4 text-sm">{item.title}</strong><span className="mt-1 text-xs leading-5 text-muted-foreground">{item.description}</span></button>;
}
export function FirmOnboarding() {
  const client = useQueryClient(); const create = useServerFn(createFirm);
  const [name,setName] = useState(''); const [email,setEmail] = useState(''); const [phone,setPhone] = useState('');
  const mutation = useMutation({ mutationFn: () => create({ data: { name, email, phone } }), onSuccess: () => client.invalidateQueries({ queryKey: ['workspace'] }) });
  return <><PageHeading title="Create your firm" subtitle="Set up your firm workspace before configuring LegalOS."/><form className="form-stack firm-form max-w-2xl" onSubmit={e=>{e.preventDefault();mutation.mutate();}}><label>Firm name<input required maxLength={200} className="field" value={name} onChange={e=>setName(e.target.value)}/></label><label>Contact email<input type="email" maxLength={254} className="field" value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Phone<input maxLength={50} className="field" value={phone} onChange={e=>setPhone(e.target.value)}/></label>{mutation.error&&<p role="alert">{mutation.error.message}</p>}<div><Button disabled={mutation.isPending||!name.trim()}>{mutation.isPending?'Creating firm…':'Create firm'}</Button></div></form></>;
}
export function FirmSettings() {
  const { firm, role } = useFirm(); const [active,setActive] = useState<SettingKey>('overview'); const [search,setSearch] = useState('');
  if (!firm) return <FirmOnboarding/>;
  const owner = role === 'owner';
  const filtered = groups.map(group=>({...group,items:group.items.filter(item=>`${item.title} ${item.description}`.toLowerCase().includes(search.trim().toLowerCase()))})).filter(group=>group.items.length);
  const all = groups.flatMap(group=>group.items);
  const selected = all.find(item=>item.key===active);
  const allowed = active==='overview'||active==='personal'||owner;
  return <div className="space-y-6">
    <PageHeading title="Settings" subtitle={`${firm.name} · Manage your firm and workspace preferences`}/>
    <div className="grid items-start gap-6 xl:grid-cols-[250px_minmax(0,1fr)]">
      <aside className="rounded-xl border border-border bg-card p-3" aria-label="Settings navigation">
        <button type="button" onClick={()=>setActive('overview')} aria-current={active==='overview'?'page':undefined} className={`mb-3 flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm ${active==='overview'?'bg-primary/10 font-medium text-primary':'text-muted-foreground hover:bg-muted'}`}><Settings2 size={16}/>Settings overview</button>
        <label className="mb-3 flex items-center gap-2 rounded-lg border border-border px-3"><Search size={14} className="text-muted-foreground"/><input className="h-9 min-w-0 w-full bg-transparent text-sm outline-none" aria-label="Search settings" placeholder="Find a setting…" value={search} onChange={e=>setSearch(e.target.value)}/></label>
        <nav className="space-y-4">{filtered.map(group=><div key={group.label}><p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{group.label}</p>{group.items.map(item=>{const Icon=item.icon;const locked=!owner&&item.key!=='personal';return <button key={item.key} type="button" disabled={locked} onClick={()=>setActive(item.key)} aria-current={active===item.key?'page':undefined} className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] disabled:cursor-not-allowed disabled:opacity-40 ${active===item.key?'bg-primary/10 font-medium text-primary':'text-muted-foreground hover:bg-muted hover:text-foreground'}`}><Icon size={15}/><span className="min-w-0 flex-1">{item.title}</span>{locked&&<LockKeyhole size={12}/>}</button>;})}</div>)}{!filtered.length&&<p className="px-3 py-4 text-xs text-muted-foreground">No settings match your search.</p>}</nav>
        {!owner&&<p className="mt-4 border-t border-border px-3 pt-3 text-xs leading-5 text-muted-foreground">Firm administration settings are available to active firm owners. Personal preferences remain available to you.</p>}
      </aside>
      <section className="min-w-0 space-y-5" aria-live="polite">
        {active==='overview'?<div className="space-y-5"><div className="rounded-xl border border-border bg-gradient-to-br from-muted/50 to-card p-5"><p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Current firm</p><h2 className="mt-2 text-xl font-semibold">{firm.name}</h2><p className="mt-1 max-w-xl text-sm leading-6 text-muted-foreground">Configure your firm's identity, people, legal workflows, client experience and information safeguards from one place.</p></div><div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">{all.filter(item=>owner||item.key==='personal').map(item=><Card key={item.key} item={item} onClick={()=>setActive(item.key)}/>)}</div><div className="rounded-xl border border-border p-4 text-xs leading-5 text-muted-foreground">Advanced controls are being developed. LegalOS will distinguish available settings from capabilities that still require implementation.</div></div>:!allowed?<div className="rounded-xl border border-border p-6"><LockKeyhole className="mb-3 text-muted-foreground"/><h2 className="font-semibold">Owner access required</h2><p className="mt-1 text-sm text-muted-foreground">Only active firm owners can change firm administrative settings.</p></div>:<><div className="border-b border-border pb-4"><div className="flex items-center gap-2 text-xs text-muted-foreground"><button type="button" onClick={()=>setActive('overview')}>Settings</button><ChevronRight size={13}/>{selected?.title??'My preferences'}</div><h2 className="mt-3 text-xl font-semibold">{selected?.title??'My preferences'}</h2><p className="mt-1 text-sm text-muted-foreground">{subtitles[active]}</p></div>
          {active==='profile'&&<FirmProfile/>}{active==='team'&&<TeamAccess/>}{active==='experience'&&<ClientExperience/>}{active==='personal'&&<PersonalSettings/>}{active==='integrations'&&<><div className="rounded-xl border border-border p-5"><h3 className="font-medium">Connected services</h3><p className="mt-1 text-sm text-muted-foreground">Manage external services and authorisations in the integrations directory.</p><Link to="/integrations" className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary">Open integrations <ArrowRight size={14}/></Link></div><Placeholder title="Connection health & sync history" description="Per-firm connection status, granted permissions, last successful sync, errors and disconnect controls." next="Secure OAuth connections and provider-specific sync monitoring." /></>}
          {active==='practice'&&<><div className="space-y-4"><div className="rounded-xl border border-border p-5"><div className="flex items-start gap-3"><BriefcaseBusiness size={19}/><div><h3 className="font-medium">Enquiry pipelines</h3><p className="mt-1 text-sm leading-6 text-muted-foreground">LegalOS already supports firm-specific enquiry pipelines, stage configuration, default pipelines and practice-area routing. Open Clients & CRM and select Pipelines to manage them.</p><Link to="/clients" className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary">Open Clients & CRM <ArrowRight size={14}/></Link></div></div></div></div><Placeholder title="Practice areas & matter types" description="Define the areas of law your firm handles, matter templates and default intake routing." next="Firm-scoped practice taxonomy and matter creation defaults."/><Placeholder title="Statuses, categories & custom fields" description="Configure enquiry and matter stages, task categories, court locations, document classifications and firm-specific fields." next="Validated configuration tables with safe historical-data handling."/><Placeholder title="Numbering & reference conventions" description="Set matter, client and invoice reference formats without duplicate identifiers." next="Transactional sequence allocation and firm-specific numbering rules."/></>}
          {active==='workflows'&&<><Placeholder title="Matter workflow templates" description="Create reusable matter-opening, court preparation, disclosure, client onboarding and closure checklists." next="Versioned templates that can be safely applied to existing matters."/><Placeholder title="Automation rules" description="Define events, conditions, actions, approvals and assigned owners. Every automated action must be traceable and recoverable." next="Auditable workflow engine with retries, idempotency and failure queues."/></>}
          {active==='billing'&&<><div className="rounded-xl border border-border p-5"><h3 className="font-medium">Billing workspace</h3><p className="mt-1 text-sm text-muted-foreground">Invoices, recorded payments and outstanding balances are managed in Payments.</p><Link to="/payments" className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary">Open payments <ArrowRight size={14}/></Link></div><Placeholder title="Invoice defaults & payment terms" description="Configure invoice numbering, due dates, payment instructions, tax treatment, reminders and templates." next="Firm-scoped financial settings and invoice-generation integration."/><Placeholder title="Trust accounting" description="The existing invoice and payment features are not a trust accounting system. Trust money needs a dedicated compliant ledger and reconciliation workflow." next="Separate trust ledger, controls, reconciliation and jurisdiction-specific compliance review."/></>}
          {active==='security'&&<><div className="rounded-xl border border-border p-5"><div className="flex items-start gap-3"><Fingerprint size={19}/><div><h3 className="font-medium">Firm access model</h3><p className="mt-1 text-sm leading-6 text-muted-foreground">LegalOS currently uses authenticated firm membership, owner/solicitor/staff roles, database row-level security and matter-level document access checks where supported. This is not yet a firm-wide security policy editor.</p></div></div></div><Placeholder title="Authentication policy" description="Multi-factor requirements, session duration, trusted devices and sign-in alerts must be enforced by authentication and server layers." next="Provider-backed authentication policy and session controls."/><Placeholder title="Privacy, retention & data access" description="Define retention schedules, legal holds, export approvals, deletion workflows and privacy request handling." next="Auditable retention policies with matter and legal-hold safeguards."/></>}
          {active==='documents'&&<><div className="rounded-xl border border-border p-5"><h3 className="font-medium">Document Centre</h3><p className="mt-1 text-sm text-muted-foreground">The firm document library, folders, versions and activity are managed in Documents.</p><Link to="/documents" className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary">Open Documents <ArrowRight size={14}/></Link></div><Placeholder title="Document defaults" description="Configure default folder templates, metadata fields, naming conventions, categories and version behaviour." next="Firm-scoped document configuration integrated with upload and filing workflows."/><Placeholder title="Retention, processing & recovery" description="OCR, extraction, indexing, retention schedules, legal holds and processing recovery need real background-processing infrastructure." next="Secure document-processing pipeline and lifecycle controls."/></>}
          {active==='audit'&&<><div className="rounded-xl border border-border p-5"><div className="flex items-start gap-3"><Activity size={19}/><div><h3 className="font-medium">Firm activity history</h3><p className="mt-1 text-sm leading-6 text-muted-foreground">LegalOS records selected firm and document activity. The existing audit viewer is available from the Today overview. This section will become the central place for configuration changes, access events and compliance records.</p><Link to="/" className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-primary">Open firm overview <ArrowRight size={14}/></Link></div></div></div><Placeholder title="Configuration change history" description="Track who changed a setting, its previous and new values, when it changed and the affected firm." next="Structured audit events for all administrative settings mutations."/><Placeholder title="Compliance register" description="Manage review dates, retention obligations, access reviews and outstanding compliance actions." next="Configurable compliance register with ownership and evidence history."/></>}
          {active==='personal'&&<><div className="rounded-xl border border-border p-5"><div className="flex items-start gap-3"><Bell size={19}/><div><h3 className="font-medium">Notifications & appearance</h3><p className="mt-1 text-sm leading-6 text-muted-foreground">The workspace header controls light/dark appearance. The notification centre displays firm attention items, but email, push and scheduled personal reminders are not connected yet.</p></div></div></div><Placeholder title="My profile & signature" description="Your name, contact details, professional details, correspondence signature and personal defaults." next="User profile settings separated from firm-wide identity."/><Placeholder title="Calendar & notification preferences" description="Choose your timezone, calendar defaults, reminder lead times, notification channels and quiet hours." next="Per-user preferences with delivery history."/></>}
        </>}
      </section>
    </div>
  </div>;
}
function FirmProfile() {
  const {firm}=useFirm();const client=useQueryClient();const save=useServerFn(saveFirm);
  const [name,setName]=useState(firm?.name??'');const [email,setEmail]=useState(firm?.contact_email??'');const [phone,setPhone]=useState(firm?.phone??'');const [address,setAddress]=useState(firm?.address??'');const [saved,setSaved]=useState(false);
  const changed=name.trim()!==(firm?.name??'')||email.trim()!==(firm?.contact_email??'')||phone.trim()!==(firm?.phone??'')||address.trim()!==(firm?.address??'');
  const mutation=useMutation({mutationFn:()=>save({data:{firmId:firm?.id??'',name:name.trim(),email:email.trim(),phone:phone.trim(),address:address.trim()}}),onSuccess:async()=>{setSaved(true);await client.invalidateQueries({queryKey:['workspace']});}});
  return <form className="max-w-2xl space-y-5" onSubmit={e=>{e.preventDefault();setSaved(false);mutation.mutate();}}><div className="rounded-xl border border-border p-5"><SectionHeading title="Firm identity" subtitle="These details identify your firm throughout LegalOS."/><div className="form-stack mt-4"><label>Firm or trading name<input required maxLength={200} className="field" value={name} onChange={e=>{setName(e.target.value);setSaved(false);}}/></label><label>Contact email<input type="email" maxLength={254} className="field" value={email} onChange={e=>{setEmail(e.target.value);setSaved(false);}}/></label><label>Business phone<input maxLength={50} className="field" value={phone} onChange={e=>{setPhone(e.target.value);setSaved(false);}}/></label><label>Business address<textarea maxLength={1000} rows={3} className="field min-h-20" value={address} onChange={e=>{setAddress(e.target.value);setSaved(false);}}/></label></div></div><Placeholder title="Branding & correspondence identity" description="Logo, brand colours, document letterhead, office locations and firm-wide email signatures. The current firm schema does not yet store these settings." next="Firm branding model and document-template integration."/>{mutation.error&&<p role="alert" className="text-sm text-destructive">{mutation.error.message}</p>}{saved&&<p role="status" className="flex items-center gap-2 text-sm text-emerald-700"><Check size={15}/>Firm details saved.</p>}<Button disabled={!changed||mutation.isPending}>{mutation.isPending?'Saving…':'Save changes'}</Button></form>;
}
function TeamAccess() {
  const {firm,userId}=useFirm();const client=useQueryClient();const get=useServerFn(getMembers);const getHistory=useServerFn(getMembershipHistory);const add=useServerFn(addMember);const change=useServerFn(changeMember);const id=firm?.id??'';
  const [email,setEmail]=useState('');const [role,setRole]=useState<MemberRole>('staff');const [search,setSearch]=useState('');const [statusFilter,setStatusFilter]=useState('all');const [roleFilter,setRoleFilter]=useState('all');
  const members=useQuery({queryKey:['firm',id,'members'],queryFn:()=>get({data:{firmId:id}}),enabled:!!id});const history=useQuery({queryKey:['firm',id,'membership-history'],queryFn:()=>getHistory({data:{firmId:id}}),enabled:!!id});const rows=members.data??[];
  const refresh=async()=>{await client.invalidateQueries({queryKey:['firm',id,'members']});await client.invalidateQueries({queryKey:['firm',id,'membership-history']});await client.invalidateQueries({queryKey:['workspace']});};
  const addMutation=useMutation({mutationFn:()=>add({data:{firmId:id,email:email.trim(),role}}),onSuccess:async()=>{setEmail('');await refresh();}});
  const changeMutation=useMutation({mutationFn:(data:{firmId:string;id:string;role:MemberRole;status:MemberStatus})=>change({data}),onSuccess:refresh});
  const visible=rows.filter(m=>[m.full_name??'',m.email??'',m.role,m.status].join(' ').toLowerCase().includes(search.trim().toLowerCase())&&(statusFilter==='all'||m.status===statusFilter)&&(roleFilter==='all'||m.role===roleFilter));
  return <div className="space-y-5"><div className="grid gap-3 sm:grid-cols-5">{[['Team members',rows.length],['Active',rows.filter(m=>m.status==='active').length],['Active owners',rows.filter(m=>m.status==='active'&&m.role==='owner').length],['Suspended',rows.filter(m=>m.status==='suspended').length],['Revoked',rows.filter(m=>m.status==='revoked').length]].map(([label,value])=><div key={label} className="rounded-xl border border-border p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p></div>)}</div>
    <section className="rounded-xl border border-border p-5"><SectionHeading title="Role guide" subtitle="The current firm roles are deliberately simple. A role applies across the firm; matter-specific ethical walls remain separate access controls."/><div className="mt-4 grid gap-3 md:grid-cols-3"><div className="rounded-lg bg-muted/40 p-4"><strong className="text-sm">Firm owner</strong><p className="mt-2 text-xs leading-5 text-muted-foreground">Firm administration, membership management and access to owner-level settings.</p></div><div className="rounded-lg bg-muted/40 p-4"><strong className="text-sm">Solicitor</strong><p className="mt-2 text-xs leading-5 text-muted-foreground">Legal practitioner role for working with firm matters and client records within assigned access.</p></div><div className="rounded-lg bg-muted/40 p-4"><strong className="text-sm">Staff</strong><p className="mt-2 text-xs leading-5 text-muted-foreground">Operational support role. This label alone does not define a granular permission set yet.</p></div></div><p className="mt-3 text-xs leading-5 text-muted-foreground">Important: these are the existing role labels, not a configurable permissions matrix. Server-side authorisation and matter restrictions remain the source of access decisions.</p></section>
    <div className="rounded-xl border border-border p-5"><SectionHeading title="Add a team member" subtitle="Add an existing LegalOS user to this firm."/><form className="mt-4 flex flex-col gap-3 sm:flex-row" onSubmit={e=>{e.preventDefault();if(role==='owner'&&!window.confirm('Add this person as a firm owner? Owners can view firm administration and manage memberships.'))return;addMutation.mutate();}}> <input type="email" required maxLength={254} className="field min-w-0 flex-1" aria-label="Member email" placeholder="name@firm.com" value={email} onChange={e=>setEmail(e.target.value)}/><select className="select-field" aria-label="New member role" value={role} onChange={e=>setRole(e.target.value as MemberRole)}><option value="staff">Staff</option><option value="solicitor">Solicitor</option><option value="owner">Firm owner</option></select><Button disabled={addMutation.isPending||!email.trim()}>{addMutation.isPending?'Adding…':'Add member'}</Button></form><p className="mt-2 text-xs text-muted-foreground">This adds an existing LegalOS account to the firm. It does not send an email invitation; invitation and account-registration workflows are not connected yet.</p>{addMutation.error&&<p role="alert" className="mt-3 text-sm text-destructive">{addMutation.error.message}</p>}</div>
    <div className="rounded-xl border border-border p-5"><SectionHeading title="Firm membership" subtitle="Manage the current role and membership status of each person."/><div className="my-4 flex flex-col gap-3 sm:flex-row"><div className="relative min-w-0 flex-1"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/><input className="field pl-9" aria-label="Search team members" placeholder="Search name, email or role…" value={search} onChange={e=>setSearch(e.target.value)}/></div><select className="select-field" aria-label="Filter membership status" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="all">All memberships</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="revoked">Revoked</option></select><select className="select-field" aria-label="Filter team role" value={roleFilter} onChange={e=>setRoleFilter(e.target.value)}><option value="all">All roles</option><option value="owner">Firm owners</option><option value="solicitor">Solicitors</option><option value="staff">Staff</option></select></div>
    {members.isPending?<p role="status" className="py-5 text-sm text-muted-foreground">Loading team members…</p>:members.error?<p role="alert" className="py-5 text-sm text-destructive">{members.error.message}</p>:<div className="overflow-x-auto"><table className="data-table min-w-[640px]"><thead><tr><th>Team member</th><th>Role</th><th>Membership</th><th>Added</th></tr></thead><tbody>{visible.map(m=>{const isLastActiveOwner=m.role==='owner'&&m.status==='active'&&rows.filter(member=>member.role==='owner'&&member.status==='active').length===1;return <tr key={m.id}><td><div className="table-name">{m.user_id===userId?'You':m.full_name||'Member profile unavailable'}</div><div className="table-subtext">{m.email||'Email not available'}</div></td><td><select aria-label={`Role for ${m.full_name||m.email||'member'}`} className="select-field" value={m.role} disabled={m.user_id===userId||changeMutation.isPending||isLastActiveOwner} title={isLastActiveOwner?'A firm must retain at least one active owner.':undefined} onChange={e=>{const next=e.target.value as MemberRole;if(next==='owner'&&!window.confirm('Promote this member to firm owner? Owners can manage firm settings and memberships.'))return;changeMutation.mutate({firmId:id,id:m.id,role:next,status:m.status});}}><option value="owner">Firm owner</option><option value="solicitor">Solicitor</option><option value="staff">Staff</option></select></td><td><select aria-label={`Status for ${m.full_name||m.email||'member'}`} className="select-field" value={m.status} disabled={m.user_id===userId||changeMutation.isPending||isLastActiveOwner} title={isLastActiveOwner?'A firm must retain at least one active owner.':undefined} onChange={e=>{const next=e.target.value as MemberStatus;if((next==='suspended'||next==='revoked')&&!window.confirm(next==='revoked'?'Revoke this person’s firm membership? They will lose access to this firm.':'Suspend this person’s firm membership? They will lose access until reactivated.'))return;changeMutation.mutate({firmId:id,id:m.id,role:m.role,status:next});}}><option value="active">Active</option><option value="suspended">Suspended</option><option value="revoked">Revoked</option></select></td><td className="mono">{m.created_at?new Date(m.created_at).toLocaleDateString('en-AU',{day:'2-digit',month:'short',year:'numeric'}):'—'}</td></tr>;})}</tbody></table>{!visible.length&&<p className="py-8 text-center text-sm text-muted-foreground">No team members match these filters.</p>}<p className="mt-3 text-xs text-muted-foreground">Showing {visible.length} of {rows.length} memberships.</p></div>}{changeMutation.error&&<p role="alert" className="mt-3 text-sm text-destructive">{changeMutation.error.message}</p>}</div>
    <section className="rounded-xl border border-border p-5"><SectionHeading title="Recent membership activity" subtitle="Owner-only history of membership additions, role changes and access-status changes."/><div className="mt-4 divide-y divide-border">{history.isPending?<p role="status" className="py-4 text-sm text-muted-foreground">Loading membership history…</p>:history.error?<p role="alert" className="py-4 text-sm text-destructive">{history.error.message}</p>:history.data?.length?history.data.map(event=><div key={event.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><p className="text-sm font-medium">{event.action_label} · {event.target_name}</p><p className="text-xs text-muted-foreground">{event.summary} · by {event.actor_name}</p></div><time className="shrink-0 text-xs text-muted-foreground" dateTime={event.created_at}>{new Date(event.created_at).toLocaleString('en-AU',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})}</time></div>):<p className="py-4 text-sm text-muted-foreground">No membership activity has been recorded yet.</p>}</div><p className="mt-3 text-xs text-muted-foreground">Showing up to 30 recent events. This is an audit view, not an invitation or sign-in history.</p></section>
    <section className="rounded-xl border border-border p-5"><SectionHeading title="Membership safeguards" subtitle="Actions that change access should be deliberate and reviewable."/><ul className="mt-3 list-disc space-y-2 pl-5 text-xs leading-5 text-muted-foreground"><li>Your own membership cannot be changed from this screen. The last active firm owner cannot be demoted or suspended.</li><li>Promoting someone to owner or adding a new owner requires confirmation.</li><li>Suspending or revoking a member requires confirmation and removes their active firm access.</li><li>Revoked membership is retained as a record rather than silently deleted.</li></ul></section>
    <Placeholder title="Granular permissions & matter access" description="Current firm roles are owner, solicitor and staff. Custom permission sets, delegated administration and permission presets are not yet configurable. Matter-level ethical walls remain a separate access boundary." next="Permission model with server-side enforcement, role templates and ethical-wall-aware access."/>
  </div>;
}
function ClientExperience() {
  return <div className="space-y-5"><div className="rounded-xl border border-border p-5"><SectionHeading title="Website enquiries" subtitle="Control whether prospective clients can submit an enquiry directly into your firm pipeline."/><IntakeSettings/></div><div className="rounded-xl border border-border p-5"><div className="flex items-start gap-3"><Star size={19}/><div><h3 className="font-medium">Reputation & reviews</h3><p className="mt-1 text-sm leading-6 text-muted-foreground">The previous Reviews page used sample ratings and fictional requests. Live review monitoring and requests are not connected, so those figures must not be treated as firm performance.</p><span className="mt-3 inline-flex rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground">Not connected · Setup required</span></div></div><div className="mt-4 border-t border-border pt-4"><p className="text-sm font-medium">Planned controls</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Google Business Profile connection, voluntary review requests, response tracking, consent controls and a firm-wide activity log. Requests must not be incentivised or selectively sent only to clients expected to leave positive reviews.</p></div></div><Placeholder title="Client portal & communications" description="Client portal access, message templates, consent records and communication preferences." next="Connected client communication and portal access controls."/></div>;
}

type PersonalPreferenceState = {
  theme: 'system' | 'light' | 'dark';
  accent: 'terracotta' | 'slate' | 'forest' | 'ocean';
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
  theme: 'system', accent: 'terracotta', density: 'comfortable', timezone: 'Australia/Sydney',
  weekStart: 'monday', calendarView: 'week', dateFormat: 'dd/mm/yyyy',
  notifications: { tasks: true, court: true, enquiries: true, billing: true, documents: true },
  reducedMotion: false,
  highContrast: false,
};
function PersonalSettings() {
  const { profile, userId } = useFirm();
  const client = useQueryClient();
  const saveProfile = useServerFn(updateProfile);
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [profileSaved, setProfileSaved] = useState(false);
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
  const storageKey = `legalos-preferences:${userId ?? 'local'}`;
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersonalPreferenceState>;
        const storedTheme = localStorage.getItem('legalos-theme');
        setPreferences({
          ...defaultPersonalPreferences, ...parsed,
          theme: storedTheme === 'system' || storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : parsed.theme === 'light' || parsed.theme === 'dark' ? parsed.theme : 'system',
          accent: parsed.accent === 'slate' || parsed.accent === 'forest' || parsed.accent === 'ocean' ? parsed.accent : 'terracotta',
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
        });
      } else {
        const storedTheme = localStorage.getItem('legalos-theme');
        setPreferences({ ...defaultPersonalPreferences, theme: storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : 'system' });
      }
    } catch {
      setPreferences(defaultPersonalPreferences);
    }
    setLoaded(true);
  }, [storageKey]);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(storageKey, JSON.stringify(preferences)); localStorage.setItem('legalos-theme', preferences.theme); setSaved(true); setSaveError(false); }
    catch { setSaved(false); setSaveError(true); }
  }, [loaded, preferences, storageKey]);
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
    document.documentElement.dataset['density'] = preferences.density;
    document.documentElement.classList.toggle('reduce-motion', preferences.reducedMotion);
    document.documentElement.classList.toggle('high-contrast', preferences.highContrast);
  }, [loaded, preferences.accent, preferences.density, preferences.reducedMotion, preferences.highContrast]);
  const update = <K extends keyof PersonalPreferenceState>(key: K, value: PersonalPreferenceState[K]) => {
    setPreferences(current => ({ ...current, [key]: value }));
    setSaved(false);
    setSaveError(false);
  };
  const toggleNotification = (key: keyof PersonalPreferenceState['notifications'], checked: boolean) => {
    setPreferences(current => ({ ...current, notifications: { ...current.notifications, [key]: checked } }));
    setSaved(false);
    setSaveError(false);
  };
  const initials = (profile?.full_name || profile?.email || 'LegalOS').split(/[\\s@._-]+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase()).join('');
  return <div className="space-y-5">
    <section className="rounded-xl border border-border p-5">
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
    <section className="rounded-xl border border-border p-5">
      <SectionHeading title="Appearance & personalisation" subtitle="These preferences apply to this browser and this signed-in user, not to the entire firm."/>
      <div className="settings-preference-row"><div><h3>Colour theme</h3><p>Follow your device setting or choose a fixed theme.</p></div><div className="flex flex-wrap gap-2">{(['system','light','dark'] as const).map(value=><Button key={value} type="button" size="sm" variant={preferences.theme===value?'default':'outline'} onClick={()=>update('theme',value)}>{value==='system'?'System':value==='light'?<><Sun size={14}/>Light</>:<><Moon size={14}/>Dark</>}</Button>)}</div></div>
      <div className="settings-preference-row"><div><h3>Accent colour</h3><p>Change the highlight colour used across the workspace.</p></div><div className="flex flex-wrap gap-2">{([{key:'terracotta',label:'Terracotta',color:'#a65e3c'},{key:'slate',label:'Slate',color:'#64748b'},{key:'forest',label:'Forest',color:'#47765e'},{key:'ocean',label:'Ocean',color:'#397c9a'}] as const).map(option=><button key={option.key} type="button" aria-pressed={preferences.accent===option.key} aria-label={option.label} title={option.label} onClick={()=>update('accent',option.key)} className="settings-accent-choice" data-selected={preferences.accent===option.key}><span style={{backgroundColor:option.color}}/><small>{option.label}</small></button>)}</div></div>
      <div className="settings-preference-row"><div><h3>Interface density</h3><p>Choose more breathing room or fit more information on screen.</p></div><div className="flex gap-2">{(['comfortable','compact'] as const).map(value=><Button key={value} type="button" size="sm" variant={preferences.density===value?'default':'outline'} onClick={()=>update('density',value)}>{value==='comfortable'?'Comfortable':'Compact'}</Button>)}</div></div>
      <div className="settings-preference-row"><div><h3>Reduce motion</h3><p>Limit interface animations and transitions to reduce visual movement.</p></div><Button type="button" size="sm" variant={preferences.reducedMotion?'default':'outline'} aria-pressed={preferences.reducedMotion} onClick={()=>update('reducedMotion',!preferences.reducedMotion)}>{preferences.reducedMotion?'On':'Off'}</Button></div>
      <div className="settings-preference-row"><div><h3>Higher contrast</h3><p>Strengthen text, borders and keyboard focus visibility throughout LegalOS.</p></div><Button type="button" size="sm" variant={preferences.highContrast?'default':'outline'} aria-pressed={preferences.highContrast} onClick={()=>update('highContrast',!preferences.highContrast)}>{preferences.highContrast?'On':'Off'}</Button></div>
      <p className="mt-4 text-xs text-muted-foreground">{saved?'Preferences saved on this device.':saveError?'Preferences could not be saved in this browser. Check storage permissions.':'Saving your preferences…'} Changes are personal and do not alter other members' workspaces.</p>
    </section>
    <section className="rounded-xl border border-border p-5">
      <SectionHeading title="Regional & calendar preferences" subtitle="Use consistent dates and working-week conventions throughout your own workspace."/>
      <div className="grid gap-4 pt-2 sm:grid-cols-2">
        <label className="form-stack text-sm">Timezone<select className="select-field w-full" value={preferences.timezone} onChange={event=>update('timezone',event.target.value)}><option value="Australia/Sydney">Australia — Sydney / Melbourne</option><option value="Australia/Brisbane">Australia — Brisbane</option><option value="Australia/Adelaide">Australia — Adelaide</option><option value="Australia/Perth">Australia — Perth</option><option value="Pacific/Auckland">New Zealand — Auckland</option><option value="UTC">UTC</option><option value="Europe/London">United Kingdom — London</option><option value="America/New_York">United States — New York</option><option value="America/Los_Angeles">United States — Los Angeles</option></select></label>
        <label className="form-stack text-sm">Date format<select className="select-field w-full" value={preferences.dateFormat} onChange={event=>update('dateFormat',event.target.value as PersonalPreferenceState['dateFormat'])}><option value="dd/mm/yyyy">DD/MM/YYYY (Australia)</option><option value="yyyy-mm-dd">YYYY-MM-DD (ISO)</option><option value="mm/dd/yyyy">MM/DD/YYYY (United States)</option></select></label>
        <label className="form-stack text-sm">Week starts on<select className="select-field w-full" value={preferences.weekStart} onChange={event=>update('weekStart',event.target.value as PersonalPreferenceState['weekStart'])}><option value="monday">Monday</option><option value="sunday">Sunday</option></select></label>
        <label className="form-stack text-sm">Default calendar view<select className="select-field w-full" value={preferences.calendarView} onChange={event=>update('calendarView',event.target.value as PersonalPreferenceState['calendarView'])}><option value="week">Week</option><option value="month">Month</option><option value="day">Day</option><option value="agenda">Agenda</option></select></label>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Saved for your account in this browser. Calendar now uses your selected week start and default view. Timezone and date format are saved here but are not yet applied to every date and time display.</p>
    </section>
    <section className="rounded-xl border border-border p-5">
      <SectionHeading title="Notification preferences" subtitle="Choose which kinds of firm activity you want to be notified about when delivery channels are available."/>
      <div className="divide-y divide-border">{([{key:'tasks',label:'Tasks & deadlines',description:'Assignments, due dates and overdue work'},{key:'court',label:'Court dates',description:'Upcoming hearings, changes and outcome reminders'},{key:'enquiries',label:'Client enquiries',description:'New enquiries and follow-up reminders'},{key:'billing',label:'Billing & payments',description:'Overdue invoices and payment updates'},{key:'documents',label:'Documents',description:'Uploads, filing activity and document requests'}] as const).map(item=><label key={item.key} className="flex items-center justify-between gap-4 py-3"><span><strong className="block text-sm font-medium">{item.label}</strong><small className="text-xs text-muted-foreground">{item.description}</small></span><input type="checkbox" checked={preferences.notifications[item.key]} onChange={event=>toggleNotification(item.key,event.target.checked)} aria-label={item.label}/></label>)}</div>
      <div className="mt-4 rounded-lg bg-muted/50 p-3 text-xs leading-5 text-muted-foreground">These are saved notification preferences only. Email, browser push, SMS, quiet hours and scheduled delivery are not connected yet, so changing these options does not send or suppress notifications today.</div>
    </section>
  </div>;
}
