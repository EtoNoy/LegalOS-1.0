-- Direct client follow-ups and the complete, authorised client task register.
alter table public.tasks
  add column client_id uuid,
  add constraint tasks_client_firm_fkey foreign key(client_id,firm_id) references public.clients(id,firm_id) on delete set null(client_id),
  add constraint tasks_direct_client_only check(client_id is null or (matter_id is null and enquiry_id is null));
create index tasks_direct_client_idx on public.tasks(firm_id,client_id,completed,due_at,id) where client_id is not null;
comment on column public.tasks.client_id is 'General firm-level client follow-up only. Matter and enquiry tasks retain their own relationship and access controls.';
create function public.crm_client_followups_page(_firm_id uuid,_client_id uuid,_offset integer,_limit integer)
returns jsonb language plpgsql stable security invoker set search_path='' as $fn$
declare result jsonb;
begin
  if not coalesce(public.is_firm_member(_firm_id),false) then raise exception 'Active firm membership required.' using errcode='42501';end if;
  if not exists(select 1 from public.clients where firm_id=_firm_id and id=_client_id) then raise exception 'Client not found in this firm.';end if;
  if _offset is null or _offset not between 0 and 10000000 or _limit is null or _limit not between 1 and 100 then raise exception 'Invalid follow-up page.';end if;
  with records as materialized (
    select t.id,t.title,t.matter_id,t.client_id,t.due_at,t.completed,t.updated_at,t.assignee_id,m.title as matter_title
    from public.tasks t left join public.matters m on m.id=t.matter_id and m.firm_id=t.firm_id
    where t.firm_id=_firm_id and (t.client_id=_client_id or m.client_id=_client_id)
  ), page as (
    select * from records order by completed,due_at asc nulls last,id offset _offset limit _limit
  )
  select jsonb_build_object('total',(select count(*) from records),
    'open',(select count(*) from records where not completed),
    'overdue',(select count(*) from records where not completed and due_at<now()),
    'offset',_offset,'records',coalesce((select jsonb_agg(to_jsonb(p) order by p.completed,p.due_at asc nulls last,p.id) from page p),'[]')) into result;
  return result;
end $fn$;
revoke all on function public.crm_client_followups_page(uuid,uuid,integer,integer) from public,anon;
grant execute on function public.crm_client_followups_page(uuid,uuid,integer,integer) to authenticated;
