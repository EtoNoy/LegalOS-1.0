-- One immutable decision per user-generated request. Task writes and receipt commit together.
create table public.ask_actions (
 actor uuid not null, request_id uuid not null, firm_id uuid not null, matter_id uuid not null,
 approved boolean not null, steps jsonb not null, task_ids uuid[] not null,
 decided_at timestamptz not null default clock_timestamp(),
 foreign key(matter_id,firm_id) references public.matters(id,firm_id),
 primary key(actor,request_id)
);
create index ask_actions_recent on public.ask_actions(actor,firm_id,matter_id,decided_at desc);
alter table public.ask_actions enable row level security;
revoke all on public.ask_actions from public,anon,authenticated;
grant select on public.ask_actions to authenticated;
create policy own_decisions on public.ask_actions for select to authenticated using (
 actor=(select auth.uid()) and public.has_firm_role(firm_id,array['owner','solicitor']::public.firm_role[])
 and public.can_access_matter(matter_id)
);
create function public.decide_ask_plan(_firm uuid,_matter uuid,_request uuid,_approve boolean,_steps jsonb)
returns uuid[] language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); prior public.ask_actions; ids uuid[]:='{}'; item jsonb;
begin
 perform 1 from public.matters where id=_matter and firm_id=_firm for share;
 if not found or public.can_access_matter(_matter) is not true or u is null then raise exception 'Matter access is restricted'; end if;
 perform 1 from public.firm_memberships where firm_id=_firm and user_id=u and status='active' and role in ('owner','solicitor') for share;
 if not found then raise exception 'Role unavailable'; end if;
 if _approve is null or _request is null or jsonb_typeof(_steps) is distinct from 'array'
    or jsonb_array_length(_steps) not between 2 and 5 or octet_length(_steps::text)>8000 then raise exception 'Invalid plan'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text||_request::text,0));
 select * into prior from public.ask_actions where actor=u and request_id=_request;
 if found then
  if prior.firm_id<>_firm or prior.matter_id<>_matter or prior.steps<>_steps or prior.approved<>_approve then raise exception 'Decision conflict'; end if;
  return prior.task_ids;
 end if;
 for item in select value from jsonb_array_elements(_steps) loop
  if jsonb_typeof(item->'title') is distinct from 'string' or length(btrim(item->>'title')) not between 1 and 200
    or (item->>'title') !~ '[^[:space:]]' or item - 'title' - 'due_at' <> '{}'::jsonb
    or coalesce(item->>'due_at','') !~ '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$'
    or (_approve and (item->>'due_at')::timestamptz<=clock_timestamp()) then raise exception 'Invalid step'; end if;
 end loop;
 if _approve then
  if exists(select 1 from public.matters where id=_matter and status='closed') then raise exception 'Closed matter'; end if;
  select array_agg(t.id) into ids from public.create_firm_tasks_batch(_firm,_matter,u,_steps) t;
  if cardinality(ids) is distinct from jsonb_array_length(_steps) then raise exception 'Incomplete plan'; end if;
 end if;
 insert into public.ask_actions(actor,request_id,firm_id,matter_id,approved,steps,task_ids)
 values(u,_request,_firm,_matter,_approve,_steps,ids);
 return ids;
end $$;
revoke all on function public.decide_ask_plan(uuid,uuid,uuid,boolean,jsonb) from public,anon;
grant execute on function public.decide_ask_plan(uuid,uuid,uuid,boolean,jsonb) to authenticated;
notify pgrst,'reload schema';
