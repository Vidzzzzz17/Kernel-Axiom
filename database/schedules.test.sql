begin;
insert into auth.users(id) values('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
insert into public.kernel_agents(id,user_id,name,instructions,allowed_tools)
values('10000000-0000-4000-8000-000000000001',auth.uid(),'Scheduler','Research',array['read_web']);
select public.kernel_create_schedule('10000000-0000-4000-8000-000000000001','Daily report','Read updates',
'{"frequency":"daily","timezone":"Asia/Kolkata","time":"09:00","weekdays":[1],"interval_minutes":15,"condition":{"kind":"always","url":"","text":""}}',now()+interval '1 hour');
do $$ begin
  begin
    perform public.kernel_claim_schedule(); raise exception 'Browser claimed schedule';
  exception when insufficient_privilege then null; end;
  begin
    update public.kernel_schedules set enabled=false; raise exception 'Browser directly changed schedule';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
do $$ begin if exists(select 1 from public.kernel_schedules) then raise exception 'Schedule leaked'; end if; end $$;
reset role;
do $$ declare s public.kernel_schedules; begin
  select * into s from public.kernel_schedules;
  if public.kernel_control_schedule(s.id,'pause') then raise exception 'Other owner paused schedule'; end if;
  if exists(select 1 from public.kernel_claim_schedule()) then raise exception 'Future schedule ran early'; end if;
  update public.kernel_schedules set next_run=now()-interval '1 minute';
end $$;
set local role service_role;
do $$ declare s public.kernel_schedules; begin
  select * into s from public.kernel_claim_schedule();
  if s.id is null then raise exception 'Due schedule not claimed'; end if;
  if exists(select 1 from public.kernel_claim_schedule()) then raise exception 'Live schedule lease double claimed'; end if;
  if public.kernel_finish_schedule(s.id,gen_random_uuid(),now()+interval '1 day',true,null,false,null) then raise exception 'Stale schedule lease committed'; end if;
  if not public.kernel_finish_schedule(s.id,s.lease_token,now()+interval '1 day',true,null,false,null) then raise exception 'Schedule completion failed'; end if;
  if public.kernel_finish_schedule(s.id,s.lease_token,now()+interval '1 day',true,null,false,null) then raise exception 'Completion replay accepted'; end if;
  if (select count(*) from public.kernel_jobs where schedule_id=s.id)<>1 then raise exception 'Scheduled task missing or duplicated'; end if;
  update public.kernel_schedules set next_run=now()-interval '1 minute';
  select * into s from public.kernel_claim_schedule();
  update public.kernel_schedules set lease_until=now()-interval '1 second' where id=s.id;
  select * into s from public.kernel_claim_schedule();
  if s.attempts<>2 then raise exception 'Expired schedule lease not recovered'; end if;
  update public.kernel_schedules set lease_until=now()-interval '1 second' where id=s.id;
  select * into s from public.kernel_claim_schedule();
  if s.attempts<>3 then raise exception 'Retry count lost'; end if;
  perform public.kernel_finish_schedule(s.id,s.lease_token,s.next_run,false,null,false,'Upstream failure');
  if (select enabled from public.kernel_schedules where id=s.id) then raise exception 'Exhausted schedule not paused'; end if;
  if not exists(select 1 from public.kernel_notifications where schedule_id=s.id) then raise exception 'Failure notification missing'; end if;
end $$;
reset role;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
do $$ declare s public.kernel_schedules; begin
  select * into s from public.kernel_schedules;
  perform public.kernel_control_schedule(s.id,'resume');
  select * into s from public.kernel_claim_schedule();
  perform public.kernel_control_schedule(s.id,'pause');
  if public.kernel_finish_schedule(s.id,s.lease_token,now()+interval '1 day',true,null,false,null) then raise exception 'Paused schedule committed'; end if;
  update public.kernel_schedules set config=jsonb_set(config,'{condition}','{"kind":"page_changed","url":"https://example.com","text":""}'),enabled=true;
  select * into s from public.kernel_claim_schedule();
  update public.kernel_agents set allowed_tools='{}';
  begin
    perform public.kernel_finish_schedule(s.id,s.lease_token,now()+interval '1 day',true,'hash',false,null); raise exception 'Revoked monitor enqueued task';
  exception when raise_exception then if sqlerrm<>'Monitoring permission revoked' then raise; end if; end;
  perform public.kernel_control_schedule(s.id,'delete');
  if (select count(*) from public.kernel_jobs)<>1 or exists(select 1 from public.kernel_jobs where schedule_id is not null) then raise exception 'Schedule deletion lost job history'; end if;
end $$;
rollback;
