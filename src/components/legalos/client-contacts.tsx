import { useState } from 'react';
import { useInfiniteQuery,useMutation,useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Plus, Pencil, Phone, Mail, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/legalos/primitives';
import { getCrmRelatedContacts,saveCrmRelatedContact,getCrmDuplicateReview } from '@/lib/legalos/crm-client-relationships.functions';

type Contact=Awaited<ReturnType<typeof getCrmRelatedContacts>>['records'][number];
export function ClientContacts({firmId,clientId}:{firmId:string;clientId:string}) {
  const qc=useQueryClient(); const load=useServerFn(getCrmRelatedContacts); const save=useServerFn(saveCrmRelatedContact);
  const [archived,setArchived]=useState(false);
  const [editing,setEditing]=useState<Contact|null|undefined>(undefined);
  const [name,setName]=useState(''); const [relationship,setRelationship]=useState(''); const [email,setEmail]=useState('');
  const [phone,setPhone]=useState(''); const [notes,setNotes]=useState(''); const [primary,setPrimary]=useState(false); const [archive,setArchive]=useState(false);
  const query=useInfiniteQuery({queryKey:['crm',firmId,'client-contacts',clientId,archived],initialPageParam:0,
    queryFn:({pageParam})=>load({data:{firmId,clientId,archived,offset:pageParam}}),
    getNextPageParam:p=>p.records.length&&p.offset+p.records.length<p.total?p.offset+p.records.length:undefined});
  const records=query.data?.pages.flatMap(p=>p.records)??[];
  const open=(item:Contact|null)=>{
    setName(item?.name??'');setRelationship(item?.relationship??'');setEmail(item?.email??'');setPhone(item?.phone??'');
    setNotes(item?.notes??'');setPrimary(item?.is_primary??false);setArchive(!!item?.archived_at);setEditing(item);
  };
  const mutation=useMutation({mutationFn:()=>save({data:{firmId,clientId,name,relationship,email,phone,notes,isPrimary:primary&&!archive,archived:archive,
    ...(editing?{id:editing.id,expectedUpdatedAt:editing.updated_at}:{})}}),
    onSuccess:async()=>{await qc.invalidateQueries({queryKey:['crm',firmId,'client-contacts',clientId]});setEditing(undefined);toast.success('Client contact saved.');},
    onError:error=>toast.error(error.message)});
  return <section className="profile-section space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Client contacts</h2><p className="muted-copy">People connected with this client, such as directors, family members or administrative contacts. These are not matter-specific parties.</p></div><Button size="sm" onClick={()=>open(null)}><Plus size={14}/> Add contact</Button></div>
    <div className="flex gap-1"><Button size="sm" variant={!archived?'default':'outline'} onClick={()=>setArchived(false)}>Active</Button><Button size="sm" variant={archived?'default':'outline'} onClick={()=>setArchived(true)}>Archived</Button></div>
    {query.isPending?<p role="status">Loading contacts…</p>:query.error?<div role="alert" className="notice-band">{query.error.message}<Button size="sm" variant="outline" onClick={()=>query.refetch()}>Retry</Button></div>:records.length?<div className="grid grid-cols-1 md:grid-cols-2 gap-3">{records.map(item=><article key={item.id} className="border rounded-lg p-4 space-y-2"><div className="flex items-start justify-between gap-2"><div><h3 className="font-medium">{item.name}</h3><p className="muted-copy">{item.relationship}{item.is_primary?' · Primary contact':''}</p></div><Button variant="ghost" size="icon" aria-label={'Edit '+item.name} onClick={()=>open(item)}><Pencil size={15}/></Button></div>{item.email&&<p className="text-sm break-all"><Mail size={13} className="inline mr-1"/><a href={'mailto:'+item.email} className="text-primary hover:underline">{item.email}</a></p>}{item.phone&&<p className="text-sm"><Phone size={13} className="inline mr-1"/><a href={'tel:'+item.phone.replace(/[^+\d]/g,'')} className="text-primary hover:underline">{item.phone}</a></p>}{item.notes&&<p className="text-sm whitespace-pre-wrap break-words">{item.notes}</p>}</article>)}</div>:<div className="empty-state"><Users size={24}/><p>{archived?'No archived contacts.':'No related contacts recorded.'}</p>{!archived&&<Button size="sm" variant="outline" onClick={()=>open(null)}>Add contact</Button>}</div>}
    {query.hasNextPage&&<Button size="sm" variant="outline" disabled={query.isFetchingNextPage} onClick={()=>query.fetchNextPage()}>Load more contacts</Button>}
    {editing!==undefined&&<Modal title={editing?'Edit client contact':'Add client contact'} onClose={()=>{if(!mutation.isPending)setEditing(undefined);}}>
      <form className="form-stack" onSubmit={event=>{event.preventDefault();mutation.mutate();}}>
        <label>Name<input className="field" required maxLength={200} value={name} onChange={event=>setName(event.target.value)}/></label>
        <label>Relationship or role<input className="field" required maxLength={120} value={relationship} onChange={event=>setRelationship(event.target.value)} placeholder="e.g. Director, family member, assistant"/></label>
        <label>Email<input className="field" type="email" maxLength={254} value={email} onChange={event=>setEmail(event.target.value)}/></label>
        <label>Phone<input className="field" type="tel" maxLength={50} value={phone} onChange={event=>setPhone(event.target.value)}/></label>
        <label>Relationship notes<textarea className="field" rows={3} maxLength={2000} value={notes} onChange={event=>setNotes(event.target.value)}/></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={primary&&!archive} disabled={archive} onChange={event=>setPrimary(event.target.checked)}/> Primary contact</label><p className="muted-copy">Selecting a primary contact replaces the previous primary contact. It does not establish legal authority or permission to disclose confidential information.</p>
        {editing&&<label className="flex items-center gap-2"><input type="checkbox" checked={archive} onChange={event=>{setArchive(event.target.checked);if(event.target.checked)setPrimary(false);}}/> Archived (reversible)</label>}
        <div className="heading-actions"><Button type="button" variant="outline" disabled={mutation.isPending} onClick={()=>setEditing(undefined)}>Cancel</Button><Button type="submit" disabled={mutation.isPending||!name.trim()||!relationship.trim()}>{mutation.isPending?'Saving…':'Save contact'}</Button></div>
      </form>
    </Modal>}
  </section>;
}
export function ClientDuplicateReview({firmId,onOpenClient,onClose}:{firmId:string;onOpenClient:(id:string)=>void;onClose:()=>void}) {
  const load=useServerFn(getCrmDuplicateReview);
  const query=useInfiniteQuery({queryKey:['crm',firmId,'duplicate-review'],initialPageParam:0,queryFn:({pageParam})=>load({data:{firmId,offset:pageParam}}),
    getNextPageParam:p=>p.groups.length&&p.offset+p.groups.length<p.total?p.offset+p.groups.length:undefined});
  const groups=query.data?.pages.flatMap(p=>p.groups)??[];
  return <Modal title="Possible duplicate clients" onClose={onClose} wide><div className="space-y-4">
    <p className="muted-copy">Identifies groups across the entire client register sharing an exact email (ignoring case) or exact phone digits. Shared contact details can be legitimate. Review the records; no data is automatically merged, moved or deleted.</p>
    {query.isPending?<p role="status">Checking client register…</p>:query.error?<div role="alert" className="notice-band">{query.error.message}<Button size="sm" variant="outline" onClick={()=>query.refetch()}>Retry</Button></div>:groups.length?<><p className="muted-copy">{groups.length} of {query.data?.pages[0]?.total??0} matching groups</p>{groups.map(group=><section key={group.kind+':'+group.key} className="rounded-lg border p-3 space-y-2"><h3 className="font-medium">Shared {group.kind}: {group.key}</h3><p className="muted-copy">{group.total} matching clients</p><ul className="space-y-2">{group.clients.map(item=><li key={item.id} className="flex items-center justify-between gap-2 border-t pt-2"><div><p className="text-sm font-medium">{item.name}</p><p className="muted-copy capitalize">{item.client_type} · {item.status} · Added {new Date(item.created_at).toLocaleDateString('en-AU')}</p></div><Button size="sm" variant="outline" onClick={()=>onOpenClient(item.id)}>Open client</Button></li>)}</ul>{group.total>group.clients.length&&<p className="muted-copy">Showing the first {group.clients.length}. Use the client search to see the remaining records.</p>}</section>)}{query.hasNextPage&&<Button size="sm" variant="outline" disabled={query.isFetchingNextPage} onClick={()=>query.fetchNextPage()}>Load more groups</Button>}</>:<p className="muted-copy">No exact shared email or phone groups found. This does not prove that every client is unique.</p>}
  </div></Modal>;
}
