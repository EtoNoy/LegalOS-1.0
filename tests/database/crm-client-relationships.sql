-- Rollback-only client relationships and duplicate review QA.
do $qa$
declare f uuid:=gen_random_uuid(); f2 uuid:=gen_random_uuid(); o uuid:=gen_random_uuid(); s uuid:=gen_random_uuid(); x uuid:=gen_random_uuid();
  c uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); other_c uuid:=gen_random_uuid();
  first_id uuid; second_id uuid; version timestamptz; report jsonb; caught boolean;
begin
  begin
    insert into auth.users(id,email) values(o,o||'@example.invalid'),(s,s||'@example.invalid'),(x,x||'@example.invalid');
    perform set_config('request.jwt.claim.sub',o::text,true);
    insert into public.firms(id,name) values(f,'Synthetic CRM client contacts QA'),(f2,'Synthetic CRM client contacts outsider QA');
    insert into public.firm_memberships(firm_id,user_id,role,status) values(f,o,'owner','active'),(f,s,'solicitor','active'),(f2,x,'owner','active');
    insert into public.clients(id,firm_id,name,email,phone) values(c,f,'Synthetic client one','same@example.invalid','0412 345 678'),(c2,f,'Synthetic client two','SAME@EXAMPLE.INVALID','0412345678'),(other_c,f2,'Synthetic unrelated','same@example.invalid','0412345678');
    execute 'set local role authenticated';
    first_id:=public.save_crm_client_contact(f,c,null,'Synthetic Director','Director','director@example.invalid',null,null,true,false,null);
    second_id:=public.save_crm_client_contact(f,c,null,'Synthetic Assistant','Assistant',null,'0400000000',null,true,false,null);
    if (select count(*) from public.crm_client_contacts where client_id=c and is_primary)<>1
      or not exists(select 1 from public.crm_client_contacts where id=second_id and is_primary) then raise exception 'primary replacement failed';end if;
    select updated_at into version from public.crm_client_contacts where id=second_id;
    caught:=false;
    begin
      perform public.save_crm_client_contact(f,c,second_id,'Stale write','Assistant',null,null,null,false,false,version-interval '1 day');
    exception when raise_exception then if sqlerrm not like 'This contact changed%' then raise;end if; caught:=true;end;
    if not caught then raise exception 'stale contact save accepted';end if;
    perform public.save_crm_client_contact(f,c,second_id,'Synthetic Assistant','Assistant',null,'0400000000',null,false,true,version);
    if not exists(select 1 from public.crm_client_contacts where id=second_id and archived_at is not null and not is_primary) then raise exception 'archive failed';end if;
    report:=public.crm_client_duplicate_groups(f,0,20);
    if (report->>'total')::int<>2 or jsonb_array_length(report->'groups')<>2 then raise exception 'expected 2 exact duplicate groups';end if;
    if exists(select 1 from jsonb_array_elements(report->'groups') grp where (grp->>'total')::int<>2 or jsonb_array_length(grp->'clients')<>2) then raise exception 'duplicate group exposed other firm';end if;
    perform set_config('request.jwt.claim.sub',s::text,true);
    if (select count(*) from public.crm_client_contacts where client_id=c)<>2 then raise exception 'member contact read failed';end if;
    caught:=false;
    begin update public.crm_client_contacts set client_id=c2 where id=first_id; exception when insufficient_privilege then caught:=true;end;
    if not caught then raise exception 'contact reassignment allowed';end if;
    caught:=false;
    begin delete from public.crm_client_contacts where id=first_id; exception when insufficient_privilege then caught:=true;end;
    if not caught then raise exception 'hard deletion allowed';end if;
    perform set_config('request.jwt.claim.sub',x::text,true);
    if exists(select 1 from public.crm_client_contacts where client_id=c) then raise exception 'cross-firm contacts exposed';end if;
    caught:=false;
    begin perform public.crm_client_duplicate_groups(f,0,20); exception when insufficient_privilege then caught:=true;end;
    if not caught then raise exception 'cross-firm duplicate report exposed';end if;
    execute 'reset role';raise exception 'crm_contacts_rollback';
  exception when raise_exception then if sqlerrm<>'crm_contacts_rollback' then raise;end if;
  end;
end $qa$;
do $rollback_check$ begin
  if exists(select 1 from public.firms where name in ('Synthetic CRM client contacts QA','Synthetic CRM client contacts outsider QA')) then raise exception 'QA fixture survived';end if;
end $rollback_check$;
