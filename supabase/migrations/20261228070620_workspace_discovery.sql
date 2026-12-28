-- Only latest titles, with the same access boundary as drafting_read. Never return bodies.
create function public.discovery_draft_heads(_firm uuid)
returns table(draft_id uuid,matter_id uuid,draft_title text)
language sql stable security definer set search_path='' as $$
 select distinct on(d.matter_id,d.draft) d.draft,d.matter_id,d.title
 from private.legal_drafts d join public.matters m on m.firm_id=d.firm_id and m.id=d.matter_id
 where d.firm_id=_firm and auth.uid() is not null and public.is_firm_member(_firm)
 and public.has_firm_role(_firm,array['owner','solicitor']::public.firm_role[])
 and public.can_access_matter(m.id)
 order by d.matter_id,d.draft,d.revision desc
$$;
revoke all on function public.discovery_draft_heads(uuid) from public,anon;
grant execute on function public.discovery_draft_heads(uuid) to authenticated;

-- Explicit, bounded, read-only discovery. Caller RLS applies separately to each branch.
create function public.workspace_discovery(_firm uuid,_terms text)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare q tsquery; result jsonb;
begin
 if auth.uid() is null or public.is_firm_member(_firm) is not true
    or length(btrim(coalesce(_terms,''))) not between 2 and 500 then
    raise exception 'Search unavailable';
 end if;
 select string_agg(quote_literal(word),' | ')::tsquery into q from
   (select word from unnest(tsvector_to_array(to_tsvector('english',_terms))) word
    where length(word)>1 order by length(word) desc,word limit 24) tokens;
 if q is null then return '[]'::jsonb;end if;
 with records(kind,record_id,target,tab,title,body) as (
 select 'Client',id,id,'client',name,concat_ws(' ',email,phone) from public.clients where firm_id=_firm
 union all select 'Enquiry',id,id,'enquiry',name,concat_ws(' ',email,phone,message,practice_area,status,referral_details) from public.enquiries where firm_id=_firm
 union all select 'Enquiry note',n.id,e.id,'enquiry',e.name,n.body from public.crm_enquiry_notes n join public.enquiries e on e.id=n.enquiry_id and e.firm_id=n.firm_id where n.firm_id=_firm
 union all select 'Matter',id,id,'overview',title,concat_ws(' ',reference,practice_area,court,charges,status,legal_aid_reference) from public.matters where firm_id=_firm
 union all select 'Task',id,id,'task',title,concat_ws(' ',due_at,case when completed then 'completed' else 'open' end) from public.tasks where firm_id=_firm
 union all select 'Communication',id,id,'communication',coalesce(subject,channel::text),body from public.communications where firm_id=_firm
 union all select 'Document',id,id,'document',name,concat_ws(' ',category,description,array_to_string(tags,' ')) from public.documents where firm_id=_firm and status<>'archived'
 union all select 'Calendar event',id,matter_id,'dates',title,concat_ws(' ',kind,starts_at,court,location,notes,outcome,status) from public.matter_events where firm_id=_firm
 union all select 'Party',id,matter_id,'people',name,concat_ws(' ',role,email,phone,notes) from public.matter_parties where firm_id=_firm
 union all select 'Requirement',id,matter_id,'preparation',title,concat_ws(' ',description,waiting_on,resolution_note,progress_state) from public.matter_requirements where firm_id=_firm
 union all select 'Disclosure',id,matter_id,'preparation',title,concat_ws(' ',description,source,notes,status) from public.matter_disclosure_items where firm_id=_firm
 union all select 'Evidence',id,matter_id,'preparation',title,concat_ws(' ',description,evidence_type,exhibit_reference,source_name,source_reference) from public.matter_evidence_items where firm_id=_firm
 union all select 'Custody',c.id,c.matter_id,'preparation',e.title,concat_ws(' ',c.event_type,c.from_person,c.to_person,c.location,c.notes) from public.matter_evidence_custody_events c join public.matter_evidence_items e on e.id=c.evidence_id and e.firm_id=c.firm_id and e.matter_id=c.matter_id where c.firm_id=_firm
 union all select 'Time entry',id,matter_id,'time',left(description,120),work_date::text from public.matter_time_entries where firm_id=_firm
 union all select 'Cost review',id,matter_id,'billing','Revision '||revision,concat_ws(' ',status,rationale,review_note) from public.cost_revisions where firm_id=_firm
 union all select 'Invoice',id,coalesce(matter_id,client_id),case when matter_id is null then 'client' else 'billing' end,number::text,concat_ws(' ',status,notes,due_on) from public.invoices where firm_id=_firm
 union all select 'Invoice item',l.id,coalesce(i.matter_id,i.client_id),case when i.matter_id is null then 'client' else 'billing' end,i.number::text,l.description from public.invoice_items l join public.invoices i on i.id=l.invoice_id and i.firm_id=l.firm_id where l.firm_id=_firm
 union all select 'Payment',p.id,coalesce(i.matter_id,i.client_id),case when i.matter_id is null then 'client' else 'billing' end,i.number::text,concat_ws(' ',p.method,p.paid_on,p.amount_cents) from public.payments p join public.invoices i on i.id=p.invoice_id and i.firm_id=p.firm_id where p.firm_id=_firm
 union all select 'Draft',draft_id,matter_id,'draft',draft_title,'' from public.discovery_draft_heads(_firm)
 union all select 'My AI conversation',turn_id,matter_id,'overview',left(question,120),answer from public.matter_ai_turns where firm_id=_firm and actor_id=auth.uid()
 ), scored as (
 select r.*,m.title as matter,ts_rank_cd(v.vec,q,32)+case when strpos(lower(r.title),lower(_terms))>0 then 1 else 0 end score
 from records r left join public.matters m on m.id=r.target and m.firm_id=_firm
 cross join lateral (select setweight(to_tsvector('english',left(concat_ws(' ',r.kind,r.title),1024)),'A') ||
 to_tsvector('english',left(concat_ws(' ',r.body,m.reference,m.title),8000)) vec) v
 where r.target is not null and (r.tab in ('client','enquiry','task','communication','document') or m.id is not null) and v.vec @@ q
 ), ranked as (
 select *,row_number() over(partition by kind order by score desc,record_id) pos from scored
 ), best as (
 select * from ranked order by least(pos,3),score desc,kind,record_id limit 30
 )
 select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'record',record_id,'target',target,'tab',tab,
 'title',left(coalesce(nullif(title,''),kind),160),'matter',left(matter,160)) order by score desc,kind,record_id),'[]'::jsonb) into result from best;
 return result;
end $$;
revoke all on function public.workspace_discovery(uuid,text) from public,anon;
grant execute on function public.workspace_discovery(uuid,text) to authenticated;
