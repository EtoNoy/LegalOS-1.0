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

begin;
select set_config('test.version',(select current_version_id::text from documents limit 1),true);
set local role authenticated;
do $$
declare
  f uuid:=md5('firm')::uuid;
  m uuid:=md5('matter')::uuid;
  t uuid:=gen_random_uuid();
  v uuid:=current_setting('test.version')::uuid;
begin
  perform set_config('request.jwt.claim.sub',md5('1')::uuid::text,true);
  insert into matter_ai_turns(firm_id,matter_id,thread_id,turn_id,question,versions,sources)
    values(f,m,t,t,'Where?',array[v],'[]');
  update matter_ai_turns set answer='Sydney' where thread_id=t;
  if not exists(select from matter_ai_turns where answer='Sydney') then raise exception 'Missing turn'; end if;
  begin
    insert into matter_ai_turns(firm_id,matter_id,thread_id,turn_id,question,versions,sources)
    values(md5('other')::uuid,m,t,t,'Wrong firm','{}','[]');
    raise exception 'Wrong firm allowed';
  exception when insufficient_privilege then null; end;
  begin
    update matter_ai_turns set versions=array[gen_random_uuid()];
    raise exception 'Invalid version allowed';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',md5('2')::uuid::text,true);
  if exists(select from matter_ai_turns) then raise exception 'Private turn leaked'; end if;
  delete from matter_ai_turns;
  if found then raise exception 'Private turn deleted'; end if;
end $$;
reset role;
update documents set status='archived';
set local role authenticated;
select set_config('request.jwt.claim.sub',md5('1')::uuid::text,true);
do $$ begin
  if exists(select from matter_ai_turns) then raise exception 'Archived evidence visible'; end if;
end $$;
rollback;
