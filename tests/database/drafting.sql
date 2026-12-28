begin;
do $$
declare f uuid:=md5('firm')::uuid;m uuid:=md5('matter')::uuid; d uuid:=gen_random_uuid();
 b jsonb:='{"type":"doc","content":[{"type":"paragraph"}]}';
begin
 perform set_config('request.jwt.claim.sub',md5('1')::uuid::text,true);
 update public.matters set is_restricted=false where id=m;
 if public.drafting_save(f,m,d,0,'A',b)<>1 or public.drafting_save(f,m,d,0,'A',b)<>1 then raise exception 'retry';end if;
 perform set_config('request.jwt.claim.sub',md5('2')::uuid::text,true);
 perform public.drafting_save(f,m,d,1,'B',b);
 if public.drafting_read(f,m,d,1)->>'title' is distinct from 'A' or public.drafting_read(f,m,d,null)->>'title' is distinct from 'B'
 or public.drafting_read(f,m,null,null)->0 ? 'body' then raise exception 'history';end if;
 begin perform public.drafting_save(f,m,d,1,'C',b);raise exception 'overwrite';
 exception when raise_exception then if sqlerrm<>'Draft changed' then raise;end if;end;
 begin perform public.drafting_read(md5('other')::uuid,m,d,null);raise exception 'tenant';
 exception when raise_exception then if sqlerrm<>'Unavailable' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',md5('1')::uuid::text,true);
 update public.matters set is_restricted=true where id=m;
 perform set_config('request.jwt.claim.sub',md5('2')::uuid::text,true);
 begin perform public.drafting_save(f,m,d,2,'C',b);raise exception 'wall';
 exception when raise_exception then if sqlerrm<>'Unavailable' then raise;end if;end;
 begin perform public.drafting_read(f,m,null,null);raise exception 'wall';
 exception when raise_exception then if sqlerrm<>'Unavailable' then raise;end if;end;
 if has_table_privilege('authenticated','private.legal_drafts','select') then raise exception 'direct access';end if;
end $$;
rollback;
