-- Synthetic, rollback-only draft review verification; may also be run on the approved synthetic hosted project.
-- No fixture survives the subtransaction, even if a test fails. Do not use against client data.
do $qa$
declare
  f uuid:=gen_random_uuid(); other_f uuid:=gen_random_uuid(); m uuid:=gen_random_uuid();
  owner_id uuid:=gen_random_uuid(); solicitor_id uuid:=gen_random_uuid();
  outsider_id uuid:=gen_random_uuid(); d uuid:=gen_random_uuid();
  original jsonb:='{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Synthetic original"}]}]}';
  reviewed jsonb:='{"type":"doc","attrs":{"review":{"tracking":true,"changes":[{"by":"Synthetic solicitor","at":"2027-01-01T00:00:00.000Z","index":0,"count":1,"before":[{"type":"paragraph","content":[{"type":"text","text":"Synthetic original"}]}]}],"threads":[{"from":1,"to":3,"quote":"Sy","resolved":false,"messages":[{"by":"Synthetic solicitor","at":"2027-01-01T00:00:00.000Z","text":"Review fixture"}]}]}},"content":[{"type":"paragraph","content":[{"type":"text","text":"Synthetic proposed"}]}]}';
begin
  begin
    insert into auth.users(id,email) values
      (owner_id,owner_id::text||'@example.invalid'),
      (solicitor_id,solicitor_id::text||'@example.invalid'),
      (outsider_id,outsider_id::text||'@example.invalid');
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    insert into public.firms(id,name) values(f,'Synthetic draft QA'),(other_f,'Synthetic outsider QA');
    insert into public.firm_memberships(firm_id,user_id,role,status) values
      (f,owner_id,'owner','active'),(f,solicitor_id,'solicitor','active'),(other_f,outsider_id,'owner','active');
    insert into public.matters(id,firm_id,title,is_restricted) values(m,f,'Synthetic draft QA',true);
    insert into public.matter_access_grants(firm_id,matter_id,user_id,granted_by) values(f,m,solicitor_id,owner_id);

    execute 'set local role authenticated';
    if public.drafting_save(f,m,d,0,'Synthetic advice',original)<>1 then raise exception 'owner save assertion'; end if;
    if public.drafting_save(f,m,d,0,'Synthetic advice',original)<>1 then raise exception 'owner retry assertion'; end if;
    perform set_config('request.jwt.claim.sub',solicitor_id::text,true);
    if (public.drafting_read(f,m,d,null)->'body') is distinct from original then raise exception 'grant read assertion'; end if;
    if public.drafting_save(f,m,d,1,'Synthetic advice',reviewed)<>2 then raise exception 'review save assertion'; end if;
    if (public.drafting_read(f,m,d,null)->'body') is distinct from reviewed then raise exception 'review round trip assertion'; end if;
    if (public.drafting_read(f,m,d,null)->>'author') is distinct from solicitor_id::text then raise exception 'actor attribution assertion'; end if;
    if public.drafting_read(f,m,d,1)->'body' is distinct from original then raise exception 'history assertion'; end if;
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    begin
      perform public.drafting_save(f,m,d,1,'Stale synthetic advice',original);
      raise exception 'stale overwrite assertion';
    exception when raise_exception then if sqlerrm<>'Draft changed' then raise;end if;end;
    perform set_config('request.jwt.claim.sub',outsider_id::text,true);
    begin
      perform public.drafting_read(f,m,d,null);
      raise exception 'cross-firm read assertion';
    exception when raise_exception then if sqlerrm<>'Unavailable' then raise;end if;end;

    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    execute 'reset role';
    delete from public.matter_access_grants where firm_id=f and matter_id=m and user_id=solicitor_id;
    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub',solicitor_id::text,true);
    begin
      perform public.drafting_read(f,m,d,null);
      raise exception 'revoked read assertion';
    exception when raise_exception then if sqlerrm<>'Unavailable' then raise;end if;end;
    begin
      perform public.drafting_save(f,m,d,2,'Revoked synthetic advice',reviewed);
      raise exception 'revoked save assertion';
    exception when raise_exception then if sqlerrm<>'Unavailable' then raise;end if;end;
    execute 'reset role';
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    insert into public.matter_access_grants(firm_id,matter_id,user_id,granted_by) values(f,m,solicitor_id,owner_id);
    update public.firm_memberships set role='staff' where firm_id=f and user_id=solicitor_id;
    execute 'set local role authenticated';
    perform set_config('request.jwt.claim.sub',solicitor_id::text,true);
    begin
      perform public.drafting_read(f,m,d,null);
      raise exception 'demoted read assertion';
    exception when raise_exception then if sqlerrm<>'Unavailable' then raise;end if;end;
    begin
      perform public.drafting_save(f,m,d,2,'Demoted synthetic advice',reviewed);
      raise exception 'demoted save assertion';
    exception when raise_exception then if sqlerrm<>'Unavailable' then raise;end if;end;
    begin
      execute 'select 1 from private.legal_drafts limit 0';
      raise exception 'direct access assertion';
    exception when insufficient_privilege then null;end;
    execute 'reset role';
    if has_function_privilege('anon','public.drafting_read(uuid,uuid,uuid,integer)','execute') or has_function_privilege('anon','public.drafting_save(uuid,uuid,uuid,integer,text,jsonb)','execute') then raise exception 'anonymous RPC grant assertion';end if;

    raise sqlstate 'ZX001' using message='QA passed: force subtransaction rollback';
  exception when sqlstate 'ZX001' then null;
  end;
  if exists(select from public.firms where id in (f,other_f)) or exists(select from auth.users where id in (owner_id,solicitor_id,outsider_id)) or exists(select from private.legal_drafts where draft=d) then raise exception 'fixture rollback assertion';end if;
end
$qa$;
select 'Synthetic owner/solicitor review round trip, conflict, cross-firm isolation, grant revocation, demotion, anonymous and direct access checks passed; fixture rolled back' as result;
