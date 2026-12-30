begin;
update public.firm_memberships set status='active' where user_id=md5('4')::uuid;
set local role authenticated;
do $$
declare f uuid:=md5('firm')::uuid; m uuid:=md5('matter')::uuid; r uuid:=gen_random_uuid(); ids uuid[];
 s jsonb:='[{"title":"First","due_at":"2099-01-01T00:00:00Z"},{"title":"Next","due_at":"2099-01-02T00:00:00Z"}]';
begin
 ids:=decide_ask_plan(f,m,r,true,s);
 if cardinality(ids)<>2 or decide_ask_plan(f,m,r,true,s)<>ids then raise exception 'retry'; end if;
 perform decide_ask_plan(f,m,gen_random_uuid(),false,s);
 if (select count(*) from ask_actions)<>2 or (select count(*) from tasks where title in ('First','Next'))<>2 then raise exception 'count'; end if;
 begin perform decide_ask_plan(f,m,r,false,s); raise exception 'accepted'; exception when others then if sqlerrm<>'Decision conflict' then raise; end if; end;
 begin perform decide_ask_plan(f,m,gen_random_uuid(),true,s-1); raise exception 'short'; exception when others then if sqlerrm<>'Invalid plan' then raise; end if; end;
 begin delete from ask_actions; raise exception 'mutable'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',md5('4')::uuid::text,true);
 begin perform decide_ask_plan(f,m,r,true,s); raise exception 'staff'; exception when others then if sqlerrm<>'Role unavailable' then raise; end if; end;
 perform set_config('request.jwt.claim.sub',md5('3')::uuid::text,true);
 if exists(select from ask_actions) then raise exception 'leak'; end if;
 begin perform decide_ask_plan(f,m,r,true,s); raise exception 'cross-firm'; exception when others then if sqlerrm<>'Matter access is restricted' then raise; end if; end;
end $$;
rollback;
