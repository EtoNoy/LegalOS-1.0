begin;
select set_config('request.jwt.claim.sub',md5('1')::uuid::text,true);
select public.drafting_save(md5('firm')::uuid,md5('matter')::uuid,md5('search')::uuid,0,'obsoletefixture','{"type":"doc","content":[]}');
select public.drafting_save(md5('firm')::uuid,md5('matter')::uuid,md5('search')::uuid,1,'currentfixture','{"type":"doc","content":[]}');
insert into public.matter_events(firm_id,matter_id,title,starts_at,notes)
values(md5('firm')::uuid,md5('matter')::uuid,'Mention',now(),'eventfixture');
select public.create_firm_invoice(md5('firm')::uuid,md5('matter')::uuid,null,current_date,null,null,
 '[{"description":"billingfixture","quantity":1,"unitPriceCents":1000}]',md5('fixtureinvoice')::uuid);
set local role authenticated;
select set_config('request.jwt.claim.sub',md5('2')::uuid::text,true);
do $$
begin
 if public.workspace_discovery(md5('firm')::uuid,'currentfixture')->0->>'kind' is distinct from 'Draft'
 or public.workspace_discovery(md5('firm')::uuid,'obsoletefixture')<>'[]'::jsonb then raise exception 'draft revision';end if;
 if public.workspace_discovery(md5('firm')::uuid,'billingfixture')->0->>'kind' is distinct from 'Invoice item' then raise exception 'invoice';end if;
 if has_function_privilege('anon','public.workspace_discovery(uuid,text)','execute') then raise exception 'anon';end if;
 if jsonb_array_length(public.workspace_discovery(md5('firm')::uuid,'privileged correspondence'))=0 then raise exception 'missing';end if;
 begin
 perform public.workspace_discovery(md5('other')::uuid,'client');
 raise exception 'cross firm';
 exception when others then if sqlerrm<>'Search unavailable' then raise;end if;end;
end $$;
reset role;
update public.firm_memberships set status='active' where user_id=md5('4')::uuid;
select set_config('request.jwt.claim.sub',md5('4')::uuid::text,true);
set local role authenticated;
do $$ begin
 if public.workspace_discovery(md5('firm')::uuid,'billingfixture currentfixture')<>'[]'::jsonb then raise exception 'staff saw lawyer data';end if;
 if public.workspace_discovery(md5('firm')::uuid,'eventfixture')->0->>'tab' is distinct from 'dates' then raise exception 'staff event';end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub',md5('2')::uuid::text,true);
update public.matters set is_restricted=true where id=md5('matter')::uuid;
set local role authenticated;
do $$ begin
 if exists(select from public.discovery_draft_heads(md5('firm')::uuid)) then raise exception 'restricted draft';end if;
 if public.workspace_discovery(md5('firm')::uuid,'privileged correspondence billingfixture eventfixture')<>'[]'::jsonb then raise exception 'restricted';end if;
end $$;
rollback;
