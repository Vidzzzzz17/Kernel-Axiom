-- Run only against the disposable CI database, after platform.sql.
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
insert into public.kernel_agents(id,user_id,name,instructions) values('10000000-0000-4000-8000-000000000001',auth.uid(),'A','Analyze text');
insert into public.kernel_memories(user_id,category,content) values(auth.uid(),'preference','Private A');
select public.kernel_enqueue('10000000-0000-4000-8000-000000000001','Task',now(),'Asia/Kolkata','dedupe');
select public.kernel_enqueue('10000000-0000-4000-8000-000000000001','Task',now(),'Asia/Kolkata','dedupe');
do $$ begin
  if (select count(*) from public.kernel_jobs) <> 1 then raise exception 'Deduplication failed'; end if;
  begin
    insert into public.kernel_memories(user_id,category,content) values('00000000-0000-4000-8000-000000000002','stolen','must fail');
    raise exception 'Cross-owner insert succeeded';
  exception when insufficient_privilege then null; end;
  begin
    perform public.kernel_claim_job(); raise exception 'Browser claimed worker job';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
do $$ begin
  if exists(select 1 from public.kernel_agents) or exists(select 1 from public.kernel_memories) or exists(select 1 from public.kernel_jobs) then raise exception 'Cross-user read'; end if;
  begin
    perform public.kernel_enqueue('10000000-0000-4000-8000-000000000001','Attack',now(),'UTC','attack');
    raise exception 'Cross-user enqueue succeeded';
  exception when raise_exception then if sqlerrm <> 'Agent not available' then raise; end if; end;
end $$;
reset role;
set local role service_role;
do $$ declare j public.kernel_jobs; begin
  select * into j from public.kernel_claim_job();
  if j.id is null then raise exception 'Claim failed'; end if;
  if exists(select 1 from public.kernel_claim_job()) then raise exception 'Live lease double-claimed'; end if;
  if public.kernel_finish_job(j.id,gen_random_uuid(),'stale',null) then raise exception 'Stale lease committed'; end if;
  if not public.kernel_finish_job(j.id,j.lease_token,'Verified output',null) then raise exception 'Valid completion failed'; end if;
  if public.kernel_finish_job(j.id,j.lease_token,'duplicate',null) then raise exception 'Duplicate completion'; end if;
end $$;
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
do $$ begin
  if (select count(*) from public.kernel_notifications)<>1 then raise exception 'Notification missing'; end if;
  if (select result from public.kernel_jobs limit 1)<>'Verified output' then raise exception 'Output missing'; end if;
end $$;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
do $$ begin if exists(select 1 from public.kernel_notifications) then raise exception 'Notification leaked'; end if; end $$;
reset role;
rollback;
