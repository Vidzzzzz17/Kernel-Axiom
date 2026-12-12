begin;
insert into auth.users(id) values('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into public.kernel_agents(id,user_id,name,instructions) values
('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','A','Research'),
('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000001','B','Research');
insert into public.kernel_memories(id,user_id,category,content,agent_id) values
('20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','preference','Coffee preference',null),
('20000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002','preference','Private other account',null),
('20000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','preference','Private other agent','10000000-0000-4000-8000-000000000002');
set local role service_role;
do $$ declare owner_id uuid := '00000000-0000-4000-8000-000000000001'; mid uuid := '20000000-0000-4000-8000-000000000001'; begin
  if not public.kernel_index_memory(mid,owner_id,'Coffee preference','[1,0,0]',repeat('a',64)) then raise exception 'Indexing failed'; end if;
  if public.kernel_index_memory(mid,owner_id,'Outdated content','[0,1,0]',repeat('a',64)) then raise exception 'Stale embedding committed'; end if;
  if public.kernel_index_memory(mid,'00000000-0000-4000-8000-000000000002','Coffee preference','[0,1,0]',repeat('a',64)) then raise exception 'Cross-account indexing'; end if;
  perform public.kernel_index_memory('20000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002','Private other account','[1,0,0]',repeat('a',64));
  perform public.kernel_index_memory('20000000-0000-4000-8000-000000000003',owner_id,'Private other agent','[1,0,0]',repeat('a',64));
  if (select count(*) from public.kernel_recall_memory(owner_id,'10000000-0000-4000-8000-000000000001','coffee','[1,0,0]',repeat('a',64)))<>1 then raise exception 'Agent or owner vector isolation failed'; end if;
  if exists(select 1 from public.kernel_recall_memory(owner_id,null,'coffee','[1,0,0]',repeat('b',64))) then raise exception 'Mixed embedding models'; end if;
  if exists(select 1 from public.kernel_recall_memory(owner_id,null,'coffee','[1,0]',repeat('a',64))) then raise exception 'Mixed embedding dimensions'; end if;
end $$;
reset role;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
do $$ begin
  begin
    perform public.kernel_recall_memory('00000000-0000-4000-8000-000000000002',null,'private'); raise exception 'Client invoked service recall';
  exception when insufficient_privilege then null; end;
end $$;
update public.kernel_memories set content='Tea preference' where id='20000000-0000-4000-8000-000000000001';
do $$ begin
  if exists(select 1 from public.kernel_memories where id='20000000-0000-4000-8000-000000000001' and embedding is not null) then raise exception 'Edit retained stale embedding'; end if;
end $$;
delete from public.kernel_memories where id='20000000-0000-4000-8000-000000000001';
reset role;
set local role service_role;
do $$ begin
  if public.kernel_index_memory('20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','Tea preference','[1,0,0]',repeat('a',64)) then raise exception 'Deleted memory resurrected'; end if;
end $$;
rollback;
