begin;
select set_config('test.version',(select current_version_id::text from documents limit 1),true);
set local role authenticated;
do $$
declare
  firm uuid:=md5('firm')::uuid;
  matter uuid:=md5('matter')::uuid;
  v uuid:=current_setting('test.version')::uuid;
  n integer;
begin
  perform record_matter_ai_access(firm,matter,array[v],'read');
  begin
    perform 1 from matter_ai_access;
    raise exception 'Audit visible';
  exception when insufficient_privilege then null; end;
  for n in 1..6 loop
    perform set_config('request.jwt.claim.sub',md5(case when n in (3,4) then n::text else '1' end)::uuid::text,true);
    begin
      perform record_matter_ai_access(case when n=1 then md5('other')::uuid else firm end,
        case when n=2 then gen_random_uuid() else matter end,
        case when n=5 then array[gen_random_uuid()] when n=6 then array[v,v] else array[v] end,'gateway');
      raise exception 'Unexpected access';
    exception when raise_exception then if sqlerrm <> 'Unavailable' then raise; end if; end;
  end loop;
end $$;
reset role;
update firm_memberships set status='active' where user_id=md5('4')::uuid;
set local role authenticated;
select set_config('request.jwt.claim.sub',md5('4')::uuid::text,true);
do $$ begin
  perform record_matter_ai_access(md5('firm')::uuid,md5('matter')::uuid,'{}','read');
  raise exception 'Staff access';
exception when raise_exception then if sqlerrm <> 'Unavailable' then raise; end if; end $$;
reset role;
update matters set is_restricted=true;
set local role authenticated;
select set_config('request.jwt.claim.sub',md5('2')::uuid::text,true);
do $$ begin
  perform record_matter_ai_access(md5('firm')::uuid,md5('matter')::uuid,'{}','return');
  raise exception 'Wall bypass';
exception when raise_exception then if sqlerrm <> 'Unavailable' then raise; end if; end $$;
rollback;
