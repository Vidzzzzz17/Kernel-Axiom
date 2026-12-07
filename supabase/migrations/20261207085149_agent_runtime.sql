-- Additive runtime migration. Generate the migration filename with the Supabase CLI.
begin;
alter table public.kernel_agents add column allowed_tools text[] not null default array['memory_search']::text[];
alter table public.kernel_agents add constraint kernel_allowed_tools check (
  allowed_tools <@ array['web_search','read_web','memory_search','memory_save','agents_list','delegate_task','task_results']::text[]
);
alter table public.kernel_jobs add constraint kernel_jobs_id_owner unique(id,user_id);
alter table public.kernel_jobs add column checkpoint jsonb not null default '{}'::jsonb;
alter table public.kernel_jobs add column turns integer not null default 0 check(turns between 0 and 24);
alter table public.kernel_jobs add column parent_id uuid;
alter table public.kernel_jobs add column root_id uuid;
alter table public.kernel_jobs add column depth integer not null default 0 check(depth between 0 and 2);
alter table public.kernel_jobs add foreign key(parent_id,user_id) references public.kernel_jobs(id,user_id) on delete cascade;
alter table public.kernel_jobs add foreign key(root_id,user_id) references public.kernel_jobs(id,user_id) on delete cascade;
alter table public.kernel_jobs drop constraint kernel_jobs_status_check;
alter table public.kernel_jobs add constraint kernel_jobs_status_check check(status in ('queued','running','paused','awaiting_approval','completed','failed','terminated'));
create index kernel_jobs_parent on public.kernel_jobs(parent_id);
create index kernel_jobs_root on public.kernel_jobs(root_id);

create function kernel_private.enforce_job_budget() returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,0));
  if (select count(*) from public.kernel_jobs where user_id=new.user_id and status in ('queued','running','paused','awaiting_approval'))>=50 then raise exception 'Active job limit'; end if;
  return new;
end $$;
create trigger kernel_job_budget before insert on public.kernel_jobs for each row execute function kernel_private.enforce_job_budget();

create table public.kernel_tool_calls (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null,
  user_id uuid not null,
  call_key text not null check(length(call_key) between 1 and 100),
  name text not null,
  arguments jsonb not null check(jsonb_typeof(arguments)='object' and octet_length(arguments::text)<=32768),
  status text not null check(status in ('pending','approved','denied','running','completed','failed')),
  requires_approval boolean not null,
  observation jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key(job_id,user_id) references public.kernel_jobs(id,user_id) on delete cascade,
  unique(job_id,call_key)
);
create index kernel_tool_owner on public.kernel_tool_calls(user_id,created_at desc);
create table public.kernel_job_events (
  id bigint generated always as identity primary key,
  job_id uuid not null,
  user_id uuid not null,
  kind text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key(job_id,user_id) references public.kernel_jobs(id,user_id) on delete cascade
);
create index kernel_event_owner on public.kernel_job_events(user_id,job_id,id);
alter table public.kernel_tool_calls enable row level security;
alter table public.kernel_job_events enable row level security;
create policy owner_tool_read on public.kernel_tool_calls for select to authenticated using(user_id=(select auth.uid()));
create policy owner_event_read on public.kernel_job_events for select to authenticated using(user_id=(select auth.uid()));
revoke all on public.kernel_tool_calls,public.kernel_job_events from public,anon,authenticated;
grant select on public.kernel_tool_calls,public.kernel_job_events to authenticated;
grant all on public.kernel_tool_calls,public.kernel_job_events to service_role;

create function public.kernel_guard_job(job uuid, lease uuid) returns public.kernel_jobs
language plpgsql security definer set search_path='' as $$
declare j public.kernel_jobs;
begin
  select * into j from public.kernel_jobs where id=job and lease_token=lease and status='running' and lease_until>clock_timestamp() for update;
  if not found then raise exception 'Job lease is not active'; end if;
  if j.root_id is not null and exists(select 1 from public.kernel_jobs where id=j.root_id and status='terminated') then raise exception 'Root task terminated'; end if;
  if j.created_at<now()-interval '24 hours' then raise exception 'Job lifetime exceeded'; end if;
  return j;
end $$;

create function public.kernel_checkpoint_job(job uuid, lease uuid, state jsonb, turn_count integer, disposition text default 'continue') returns boolean
language plpgsql security definer set search_path='' as $$
declare j public.kernel_jobs;
begin
  j := public.kernel_guard_job(job,lease);
  if jsonb_typeof(state)<>'object' or octet_length(state::text)>524288 or turn_count<j.turns or turn_count>24 or disposition not in ('continue','yield','approval','children') then raise exception 'Invalid checkpoint'; end if;
  if disposition='approval' and not exists(select 1 from public.kernel_tool_calls where job_id=job and status='pending') then raise exception 'No pending approval'; end if;
  update public.kernel_jobs set checkpoint=state,turns=turn_count,
    status=case disposition when 'continue' then 'running' when 'approval' then 'awaiting_approval' else 'queued' end,
    run_at=case when disposition='children' then now()+interval '30 seconds' else now() end,
    attempts=case when disposition='continue' then attempts else 0 end,
    lease_token=case when disposition='continue' then lease_token else null end,
    lease_until=case when disposition='continue' then lease_until else null end,updated_at=now()
  where id=job;
  return true;
end $$;

create function public.kernel_prepare_tool(job uuid, lease uuid, slot text, tool text, args jsonb) returns public.kernel_tool_calls
language plpgsql security definer set search_path='' as $$
declare j public.kernel_jobs; c public.kernel_tool_calls; permission text[]; needs_consent boolean;
begin
  j := public.kernel_guard_job(job,lease);
  select allowed_tools into permission from public.kernel_agents where id=j.agent_id and user_id=j.user_id;
  if tool not in ('plan','review','finish') and not(tool=any(permission)) then raise exception 'Tool permission denied'; end if;
  if tool not in ('plan','review','finish','web_search','read_web','memory_search','memory_save','agents_list','delegate_task','task_results') then raise exception 'Unknown tool'; end if;
  select * into c from public.kernel_tool_calls where job_id=job and call_key=slot;
  if found then
    if c.name<>tool or c.arguments<>args then raise exception 'Tool arguments changed after preparation'; end if;
    return c;
  end if;
  if (select count(*) from public.kernel_tool_calls where job_id=job)>=32 then raise exception 'Tool budget exceeded'; end if;
  needs_consent := tool in ('memory_save','delegate_task');
  insert into public.kernel_tool_calls(job_id,user_id,call_key,name,arguments,status,requires_approval)
  values(job,j.user_id,slot,tool,args,case when needs_consent then 'pending' else 'approved' end,needs_consent) returning * into c;
  insert into public.kernel_job_events(job_id,user_id,kind,detail) values(job,j.user_id,'tool_prepared',jsonb_build_object('call_id',c.id,'tool',tool,'approval',needs_consent));
  if needs_consent then
    insert into public.kernel_notifications(user_id,job_id,title) values(j.user_id,job,'Task needs approval')
    on conflict(job_id) do update set title=excluded.title,read_at=null;
  end if;
  return c;
end $$;

create function public.kernel_record_tool(job uuid, lease uuid, call_id uuid, result jsonb, failed boolean default false) returns boolean
language plpgsql security definer set search_path='' as $$
declare j public.kernel_jobs; c public.kernel_tool_calls;
begin
  j := public.kernel_guard_job(job,lease);
  if octet_length(result::text)>32768 then raise exception 'Observation exceeds limit'; end if;
  select * into c from public.kernel_tool_calls where id=call_id and job_id=job for update;
  if not found or c.status not in ('approved','running') or c.requires_approval then raise exception 'Tool cannot be finalized here'; end if;
  update public.kernel_tool_calls set status=case when failed then 'failed' else 'completed' end,observation=result,updated_at=now() where id=call_id;
  insert into public.kernel_job_events(job_id,user_id,kind,detail) values(job,j.user_id,'tool_observed',jsonb_build_object('call_id',call_id,'tool',c.name,'failed',failed));
  return true;
end $$;

create function public.kernel_decide_tool(call_id uuid, decision text) returns boolean
language plpgsql security definer set search_path='' as $$
declare c public.kernel_tool_calls; j public.kernel_jobs;
begin
  if auth.uid() is null or decision not in ('approve','deny') then return false; end if;
  -- Lock job before call, matching worker lock order.
  select j0.* into j from public.kernel_jobs j0 join public.kernel_tool_calls c0 on c0.job_id=j0.id
    where c0.id=call_id and j0.user_id=auth.uid() for update of j0;
  if not found or j.status not in ('awaiting_approval','paused') then return false; end if;
  select * into c from public.kernel_tool_calls where id=call_id and user_id=auth.uid() and status='pending' and created_at>now()-interval '24 hours' for update;
  if not found then return false; end if;
  update public.kernel_tool_calls set status=case decision when 'approve' then 'approved' else 'denied' end,updated_at=now() where id=call_id;
  update public.kernel_jobs set status='queued',run_at=now(),updated_at=now() where id=j.id and status='awaiting_approval';
  insert into public.kernel_job_events(job_id,user_id,kind,detail) values(j.id,j.user_id,'approval_decision',jsonb_build_object('call_id',call_id,'decision',decision));
  return true;
end $$;

-- Side effects and their receipts commit together; retries cannot repeat them.
create function public.kernel_execute_write(job uuid, lease uuid, call_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare j public.kernel_jobs; c public.kernel_tool_calls; item uuid; result jsonb; permission text[]; root uuid;
begin
  j := public.kernel_guard_job(job,lease);
  select * into c from public.kernel_tool_calls where id=call_id and job_id=job for update;
  if not found then raise exception 'Tool not found'; end if;
  if c.status='completed' then return c.observation; end if;
  select allowed_tools into permission from public.kernel_agents where id=j.agent_id and user_id=j.user_id;
  if c.status<>'approved' or not c.requires_approval or not(c.name=any(permission)) then raise exception 'Exact action is not approved'; end if;
  if c.name='memory_save' then
    insert into public.kernel_memories(user_id,category,content) values(j.user_id,c.arguments->>'category',c.arguments->>'content') returning id into item;
    result := jsonb_build_object('memory_id',item,'saved',true);
  elsif c.name='delegate_task' then
    root := coalesce(j.root_id,j.id);
    perform pg_advisory_xact_lock(hashtextextended(j.user_id::text,0));
    if j.depth>=2 or (select count(*) from public.kernel_jobs where root_id=root)>=8 then raise exception 'Delegation budget exceeded'; end if;
    if (select count(*) from public.kernel_jobs where user_id=j.user_id and status in ('queued','running','paused','awaiting_approval'))>=50 then raise exception 'Active job limit'; end if;
    if not exists(select 1 from public.kernel_agents where id=(c.arguments->>'agent_id')::uuid and user_id=j.user_id) then raise exception 'Delegate is not owned by this user'; end if;
    insert into public.kernel_jobs(user_id,agent_id,prompt,idempotency_key,parent_id,root_id,depth)
    values(j.user_id,(c.arguments->>'agent_id')::uuid,c.arguments->>'prompt','delegation:'||c.id,j.id,root,j.depth+1) returning id into item;
    result := jsonb_build_object('job_id',item,'status','queued');
  else raise exception 'Unsupported write tool'; end if;
  update public.kernel_tool_calls set status='completed',observation=result,updated_at=now() where id=call_id;
  insert into public.kernel_job_events(job_id,user_id,kind,detail) values(job,j.user_id,'write_committed',jsonb_build_object('call_id',call_id,'tool',c.name,'receipt',result));
  return result;
end $$;

create or replace function public.kernel_control_job(job uuid, action text) returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or action not in ('pause','resume','terminate') then return false; end if;
  update public.kernel_jobs j set status=case action when 'pause' then 'paused' when 'resume' then
    case when exists(select 1 from public.kernel_tool_calls where job_id=j.id and status='pending') then 'awaiting_approval' else 'queued' end else 'terminated' end,
    lease_token=null,lease_until=null,updated_at=now()
  where id=job and user_id=auth.uid() and
    ((action='pause' and status in ('queued','running','awaiting_approval')) or (action='resume' and status='paused' and attempts<3) or (action='terminate' and status in ('queued','running','paused','awaiting_approval')));
  if not found then return false; end if;
  if action='terminate' then
    with recursive descendants as (
      select id from public.kernel_jobs where parent_id=job and user_id=auth.uid()
      union all select c.id from public.kernel_jobs c join descendants d on c.parent_id=d.id where c.user_id=auth.uid()
    )
    update public.kernel_jobs set status='terminated',lease_token=null,lease_until=null,updated_at=now()
    where id in (select id from descendants) and status in ('queued','running','paused','awaiting_approval');
  end if;
  insert into public.kernel_job_events(job_id,user_id,kind,detail) values(job,auth.uid(),'job_control',jsonb_build_object('action',action));
  return true;
end $$;

-- Preserve the original completion semantics; refresh a prior approval notification.
create or replace function public.kernel_finish_job(job uuid, lease uuid, output text, failure text) returns boolean language plpgsql security definer set search_path='' as $$
declare finished public.kernel_jobs;
begin
  if length(coalesce(output,''))>262144 then raise exception 'Result too large'; end if;
  update public.kernel_jobs set
    status=case when failure is null then 'completed' when attempts>=3 then 'failed' else 'queued' end,
    result=case when failure is null then output else null end,error=left(failure,500),
    run_at=case when failure is not null then now()+make_interval(secs=>30*power(2,attempts)::integer) else run_at end,
    lease_token=null,lease_until=null,updated_at=now()
  where id=job and lease_token=lease and status='running' and lease_until>clock_timestamp() returning * into finished;
  if not found then return false; end if;
  if finished.status in ('completed','failed') then
    insert into public.kernel_notifications(user_id,job_id,title) values(finished.user_id,job,'Task '||finished.status)
    on conflict(job_id) do update set title=excluded.title,read_at=null;
    insert into public.kernel_job_events(job_id,user_id,kind,detail) values(job,finished.user_id,'job_finished',jsonb_build_object('status',finished.status));
  end if;
  return true;
end $$;

revoke all on function public.kernel_guard_job(uuid,uuid),public.kernel_checkpoint_job(uuid,uuid,jsonb,integer,text),public.kernel_prepare_tool(uuid,uuid,text,text,jsonb),public.kernel_record_tool(uuid,uuid,uuid,jsonb,boolean),public.kernel_decide_tool(uuid,text),public.kernel_execute_write(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.kernel_guard_job(uuid,uuid),public.kernel_checkpoint_job(uuid,uuid,jsonb,integer,text),public.kernel_prepare_tool(uuid,uuid,text,text,jsonb),public.kernel_record_tool(uuid,uuid,uuid,jsonb,boolean),public.kernel_execute_write(uuid,uuid,uuid) to service_role;
grant execute on function public.kernel_decide_tool(uuid,text) to authenticated;
commit;
