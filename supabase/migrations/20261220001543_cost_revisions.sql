create table public.cost_revisions (
 id uuid primary key default gen_random_uuid(),
 firm_id uuid not null,
 matter_id uuid not null,
 client_id uuid not null,
 currency text not null check(currency in ('AUD','NZD','USD','GBP')),
 revision integer not null check(revision>0),
 budget_cents bigint not null check(budget_cents between 1 and 9000000000000000),
 extra_cents bigint not null check(extra_cents>=0),
 billed_cents bigint not null check(billed_cents>=0),
 projected_cents bigint not null check(projected_cents between 0 and 9000000000000000),
 phases jsonb not null,
 rationale text not null,
 submitted_by uuid not null,
 submitted_at timestamptz not null default clock_timestamp(),
 status text not null default 'pending' check(status in ('pending','approved','returned','withdrawn')),
 reviewed_by uuid,
 reviewed_at timestamptz,
 review_note text,
 foreign key (matter_id,firm_id) references public.matters(id,firm_id) on delete cascade,
 unique(firm_id,matter_id,client_id,currency,revision),
 check ((status='pending' and reviewed_by is null and reviewed_at is null and review_note is null)
 or (status<>'pending' and reviewed_by is not null and reviewed_at is not null and review_note is not null
 and ((status='withdrawn')=(reviewed_by=submitted_by))))
);
create index cost_review_pending on public.cost_revisions(firm_id,submitted_at) where status='pending';
alter table public.cost_revisions enable row level security;
revoke all on public.cost_revisions from public,anon,authenticated;
grant select on public.cost_revisions to authenticated,service_role;
create policy "Read accessible cost revisions" on public.cost_revisions for select to authenticated using (
 public.has_firm_role(firm_id,array['owner','solicitor']::public.firm_role[])
 and public.can_access_matter(matter_id)
 and exists (select 1 from public.matters m where m.id=cost_revisions.matter_id
 and m.firm_id=cost_revisions.firm_id and m.client_id=cost_revisions.client_id)
);

create function public.record_cost_revision(_firm uuid,_matter uuid,_client uuid,_currency text,
 _expected integer,_action text,_note text,_plan jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid();
 previous public.cost_revisions%rowtype;
 phase jsonb;
 projected numeric:=0;
 billed numeric;
 fee numeric;
 saved uuid;
begin
 if actor is null or public.has_firm_role(_firm,array['owner','solicitor']::public.firm_role[]) is not true then
   raise exception 'Billing access required.' using errcode='42501';
 end if;
 -- Serialize changes per matter, including the first submission, against wall changes.
 perform 1 from public.matters m where m.firm_id=_firm and m.id=_matter and m.client_id=_client for update;
 if not found or public.can_access_matter(_matter) is not true then
   raise exception 'Matter unavailable or restricted.' using errcode='42501';
 end if;
 if _currency is null or _currency not in ('AUD','NZD','USD','GBP') or
    _action is null or _action not in ('submit','approved','returned','withdrawn') or
    coalesce(length(btrim(_note)),0) not between 1 and 1000 then raise exception 'Invalid review details.'; end if;
 select * into previous from public.cost_revisions where firm_id=_firm and matter_id=_matter
   and client_id=_client and currency=_currency order by revision desc limit 1;
 if coalesce(previous.revision,0) is distinct from _expected then raise exception 'Revision changed.'; end if;
 select coalesce(sum(i.amount_cents),0) into billed from public.invoices i
   where i.firm_id=_firm and i.matter_id=_matter and i.currency=_currency and i.status<>'void';
 if _action='submit' then
   if previous.status='pending' then raise exception 'Resolve the pending estimate first.'; end if;
   if jsonb_typeof(_plan) is distinct from 'object' or
      jsonb_typeof(_plan->'phases') is distinct from 'array' or jsonb_array_length(_plan->'phases')>20
      or coalesce(_plan->>'budget','') !~ '^[1-9][0-9]{0,15}$'
      or coalesce(_plan->>'extra','') !~ '^[0-9]{1,16}$'
      or billed::text is distinct from _plan->>'billed' then raise exception 'Check amounts and refresh invoices.'; end if;
   projected:=billed+(_plan->>'extra')::numeric;
   for phase in select value from jsonb_array_elements(_plan->'phases') loop
     if jsonb_typeof(phase->'name') is distinct from 'string' or length(btrim(phase->>'name')) not between 1 and 100
       or coalesce(phase->>'millis','') !~ '^[1-9][0-9]{0,9}$' or (phase->>'millis')::numeric>1000000000
       or coalesce(phase->>'rate','') !~ '^[1-9][0-9]{0,15}$' or (phase->>'rate')::numeric>9000000000000000
       or phase - 'name' - 'millis' - 'rate' <> '{}'::jsonb
       or jsonb_typeof(phase->'rate')<>'number' or jsonb_typeof(phase->'millis')<>'number'
       then raise exception 'Invalid phase.'; end if;
     fee:=round((phase->>'millis')::numeric*(phase->>'rate')::numeric/1000);
     if fee<=0 then raise exception 'Invalid phase fee.'; end if;
     projected:=projected+fee;
   end loop;
   insert into public.cost_revisions(firm_id,matter_id,client_id,currency,revision,budget_cents,
     extra_cents,billed_cents,projected_cents,phases,rationale,submitted_by)
   values(_firm,_matter,_client,_currency,_expected+1,(_plan->>'budget')::bigint,
     (_plan->>'extra')::bigint,billed,projected,_plan->'phases',btrim(_note),actor) returning id into saved;
   return saved;
 end if;
 if previous.status is distinct from 'pending' or (_action='withdrawn') is distinct from (previous.submitted_by=actor)
   then raise exception 'Decision unavailable for this reviewer.'; end if;
 if _action='approved' and billed<>previous.billed_cents then raise exception 'Invoices changed. Return for revision.'; end if;
 update public.cost_revisions set status=_action,reviewed_by=actor,reviewed_at=clock_timestamp(),
    review_note=btrim(_note) where id=previous.id;
 return previous.id;
end;
$$;
revoke all on function public.record_cost_revision(uuid,uuid,uuid,text,integer,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.record_cost_revision(uuid,uuid,uuid,text,integer,text,text,jsonb) to authenticated;
