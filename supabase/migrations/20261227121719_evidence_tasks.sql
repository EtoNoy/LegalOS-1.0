-- Retain a stable locator only. No quotation or signed URL in the task.
create table private.task_evidence(
 task_id uuid primary key references public.tasks on delete cascade,
 firm_id uuid not null, matter_id uuid not null,
 version_id uuid not null references public.document_versions on delete cascade,
 generation uuid not null, ordinal integer not null, page_number integer
);
create index task_evidence_version on private.task_evidence(version_id);
alter table private.task_evidence enable row level security;
revoke all on private.task_evidence from public,anon,authenticated;

create function public.evidence_task_create(_firm uuid,_matter uuid,_task uuid,_version uuid,_generation uuid,_ordinal integer,_title text,_assignee uuid,_due timestamptz)
returns uuid language plpgsql security definer set search_path='' as $$
declare restricted boolean; pg integer;
begin
 select is_restricted into restricted from public.matters where id=_matter and firm_id=_firm for share;
 if not found or public.can_access_matter(_matter) is not true or public.has_firm_role(_firm,array['owner','solicitor']::public.firm_role[]) is not true
 or _task is null or _title is null or length(trim(_title)) not between 1 and 200 or _title !~ '[^[:space:]]'
 then raise exception 'Unavailable';end if;
 perform 1 from public.firm_memberships fm where fm.firm_id=_firm and fm.user_id=_assignee
 and fm.status='active' and fm.role in ('owner','solicitor')
 and (not restricted or fm.role='owner' or exists(select from public.matter_access_grants g where g.matter_id=_matter and g.firm_id=_firm and g.user_id=_assignee)) for share;
 if not found then raise exception 'Unavailable';end if;
 select c.page_number into pg from public.documents d
 join public.document_versions v on v.document_id=d.id and v.firm_id=d.firm_id and d.current_version_id=v.id
 join private.ai_jobs j on j.document_id=d.id and j.version_id=v.id and j.matter_id=d.matter_id and j.firm_id=d.firm_id
 join private.ai_chunks c on c.document_id=d.id and c.ordinal=_ordinal
 where d.firm_id=_firm and d.matter_id=_matter and d.status<>'archived' and v.id=_version and v.status='available'
 and v.storage_cleaned_at is null and j.generation=_generation and j.state='ready' and not c.is_ocr
 and public.can_access_document(d.id,_firm) for share of d,v,j,c;
 if not found then raise exception 'Unavailable';end if;
 perform public.record_matter_ai_access(_firm,_matter,array[_version],'return');
 insert into public.tasks(id,firm_id,matter_id,title,assignee_id,due_at,created_by)
 values(_task,_firm,_matter,trim(_title),_assignee,_due,auth.uid()) on conflict(id) do nothing;
 if found then
 insert into private.task_evidence values(_task,_firm,_matter,_version,_generation,_ordinal,pg);
 elsif not exists(select from public.tasks t join private.task_evidence l on l.task_id=t.id
 where t.id=_task and t.firm_id=_firm and t.matter_id=_matter and t.created_by=auth.uid()
 and l.firm_id=_firm and l.matter_id=_matter and l.version_id=_version and l.generation=_generation and l.ordinal=_ordinal
 and t.assignee_id=_assignee and t.title=trim(_title) and t.due_at is not distinct from _due)
 then raise exception 'Unavailable';end if;
 return _task;
end $$;

create function public.evidence_task_links(_firm uuid,_tasks uuid[])
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(l.task_id,jsonb_build_object('version',v.id,'number',v.version_number,'page',l.page_number,'ordinal',l.ordinal,
 'current',coalesce(d.current_version_id=v.id and j.generation=l.generation and j.state='ready',false))),'{}'::jsonb)
 from private.task_evidence l join public.tasks t on t.id=l.task_id and t.matter_id=l.matter_id and t.firm_id=l.firm_id
 join public.document_versions v on v.id=l.version_id and v.firm_id=l.firm_id
 join public.documents d on d.id=v.document_id and d.firm_id=l.firm_id and d.matter_id=l.matter_id
 left join private.ai_jobs j on j.document_id=d.id and j.version_id=v.id
 where l.firm_id=_firm and cardinality(_tasks)<=100 and t.id=any(_tasks)
 and d.status<>'archived' and v.status='available' and v.storage_cleaned_at is null
 and public.has_firm_role(_firm,array['owner','solicitor']::public.firm_role[])
 and public.can_access_matter(t.matter_id) and public.can_access_document(d.id,_firm)
$$;
revoke all on function public.evidence_task_create(uuid,uuid,uuid,uuid,uuid,integer,text,uuid,timestamptz),public.evidence_task_links(uuid,uuid[]) from public,anon;
grant execute on function public.evidence_task_create(uuid,uuid,uuid,uuid,uuid,integer,text,uuid,timestamptz),public.evidence_task_links(uuid,uuid[]) to authenticated;
