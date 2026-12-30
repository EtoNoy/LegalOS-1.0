begin;
set local role authenticated;
do $$
declare f uuid:=md5('firm')::uuid; a uuid:=gen_random_uuid(); m uuid:=md5('matter')::uuid;
begin
 insert into public.ask_history(firm_id,id,questions) values(f,a,array['First question','Second 5%']);
 insert into public.matter_ai_turns(firm_id,matter_id,thread_id,turn_id,question,versions,sources)
 values(f,m,a,gen_random_uuid(),'Case question','{}','[]');
 if (select count(*) from search_ask_history(f,'QUESTION',0,true))<>2
 or (select count(*) from search_ask_history(f,'%',0,true))<>1
 or (select count(*) from search_ask_history(f,'',0,false))<>1
 then raise exception 'wrong scope'; end if;
 begin
   insert into public.ask_history(firm_id,id,questions) values(md5('other')::uuid,a,array['Denied']);
   raise exception 'cross-firm write';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',md5('2')::uuid::text,true);
 if exists(select from search_ask_history(f,'',0,true)) then raise exception 'shared'; end if;
 delete from ask_history where id=a;
 perform set_config('request.jwt.claim.sub',md5('1')::uuid::text,true);
 delete from ask_history where id=a;
 if not found then raise exception 'delete unavailable'; end if;
end $$;
rollback;

begin;
select set_config('test.version',(select current_version_id::text from documents limit 1),true);
set local role authenticated;
select set_config('request.jwt.claim.sub',md5('1')::uuid::text,true);
insert into matter_ai_turns(firm_id,matter_id,thread_id,turn_id,question,versions,sources,answer)
values(md5('firm')::uuid,md5('matter')::uuid,gen_random_uuid(),gen_random_uuid(),'Question',
 array[current_setting('test.version')::uuid],'[]','permissiontest');
insert into ask_history(firm_id,id,questions)
select md5('firm')::uuid,gen_random_uuid(),array['personal '||n::text] from generate_series(1,22) n;
do $$begin
 if (select count(*) from search_ask_history(md5('firm')::uuid,'personal',20,true))<>2
 or not exists(select from search_ask_history(md5('firm')::uuid,'permissiontest',0,true))
 then raise exception 'Missing page or accessible answer';end if;
 begin
  insert into ask_history(firm_id,id,questions) values(md5('firm')::uuid,gen_random_uuid(),array_fill('bad'::text,array[7]));
  raise exception 'excess prompts';
 exception when check_violation then null;end;
end$$;
reset role;
update documents set status='archived';
set local role authenticated;
do $$begin
 if exists(select from search_ask_history(md5('firm')::uuid,'permissiontest',0,true))
 then raise exception 'archived answer searchable'; end if;
end$$;
reset role;
update firm_memberships set role='owner' where user_id=md5('2')::uuid;
update firm_memberships set status='suspended' where user_id=md5('1')::uuid;
set local role authenticated;
do $$begin
 if exists(select from search_ask_history(md5('firm')::uuid,'',0,true))
 then raise exception 'suspended access';end if;
end$$;
rollback;
