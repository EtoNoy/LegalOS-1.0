-- Explicitly saved user questions only. Derived results are always fetched afresh.
create table public.ask_history (
  actor_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  firm_id uuid not null references public.firms(id) on delete cascade,
  id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  questions text[] not null check (
    cardinality(questions) between 1 and 6 and array_ndims(questions)=1
    and array_lower(questions,1)=1 and array_position(questions,null) is null
    and octet_length(questions::text) <= 12500
    and '' <> all(questions) and array_to_string(questions,'') <> ''
  ),
  primary key(actor_id,firm_id,id)
);
create index ask_history_recent on public.ask_history(actor_id,firm_id,created_at desc);
alter table public.ask_history enable row level security;
revoke all on public.ask_history from public,anon,authenticated;
grant select,delete on public.ask_history to authenticated;
grant insert(firm_id,id,questions) on public.ask_history to authenticated;
create policy ask_personal on public.ask_history for all to authenticated using (
 actor_id=(select auth.uid()) and public.is_firm_member(firm_id)
);

-- Never bypass the live matter, document version or ethical-wall policies.
create function public.search_ask_history(_firm uuid,_term text,_offset integer,_matters boolean)
returns table(id uuid,at_time timestamptz,questions text[],matter uuid,title text)
language sql stable security invoker set search_path='' as $$
 with hits as (
   select h.id,h.created_at,h.questions,null::uuid as matter,null::text as title
   from public.ask_history h
   where h.actor_id=(select auth.uid()) and h.firm_id=_firm
     and exists(select 1 from unnest(h.questions) q where strpos(lower(q),lower(_term))>0)
   union all
   (select distinct on (t.matter_id,t.thread_id) t.thread_id,t.created_at,array[t.question],t.matter_id,m.title
   from public.matter_ai_turns t join public.matters m on m.id=t.matter_id and m.firm_id=t.firm_id
   where _matters and t.actor_id=(select auth.uid()) and t.firm_id=_firm
     and (strpos(lower(t.question),lower(_term))>0 or strpos(lower(t.answer),lower(_term))>0
       or strpos(lower(m.title),lower(_term))>0)
   order by t.matter_id,t.thread_id,t.created_at desc,t.turn_id)
 )
 select * from hits where char_length(_term)<=120 and _offset between 0 and 10000
 order by created_at desc,id,matter limit 21 offset least(10000,greatest(0,_offset))
$$;
revoke all on function public.search_ask_history(uuid,text,integer,boolean) from public,anon;
grant execute on function public.search_ask_history(uuid,text,integer,boolean) to authenticated;
notify pgrst,'reload schema';
