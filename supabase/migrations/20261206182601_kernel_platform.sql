-- Bootstrap specification. Promote with `supabase migration new kernel_platform`
-- and test on a disposable Supabase database before applying to production.
begin;
create schema if not exists kernel_private;
revoke all on schema kernel_private from public, anon, authenticated;

create table public.kernel_agents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  instructions text not null check (length(instructions) between 1 and 12000),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create table public.kernel_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (length(category) between 1 and 80),
  content text not null check (length(content) between 1 and 16000),
  search tsvector generated always as (to_tsvector('english', content)) stored,
  created_at timestamptz not null default now()
);
create index kernel_memory_search on public.kernel_memories using gin(search);
create table public.kernel_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  agent_id uuid not null,
  prompt text not null check (length(prompt) between 1 and 16000),
  status text not null default 'queued' check (status in ('queued','running','paused','completed','failed','terminated')),
  run_at timestamptz not null default now(),
  timezone text not null default 'UTC',
  idempotency_key text not null check (length(idempotency_key) between 1 and 100),
  priority integer not null default 0 check (priority between 0 and 10),
  attempts integer not null default 0,
  lease_token uuid,
  lease_until timestamptz,
  result text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (agent_id, user_id) references public.kernel_agents(id,user_id) on delete cascade,
  unique (user_id, idempotency_key)
);
create index kernel_due_jobs on public.kernel_jobs(status,run_at,priority desc);
create table public.kernel_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid not null references public.kernel_jobs(id) on delete cascade,
  title text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique(job_id)
);
create table kernel_private.quota (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  used integer not null
);

alter table public.kernel_agents enable row level security;
alter table public.kernel_memories enable row level security;
alter table public.kernel_jobs enable row level security;
alter table public.kernel_notifications enable row level security;
create policy owner_agents on public.kernel_agents to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy owner_memories on public.kernel_memories to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy owner_jobs_read on public.kernel_jobs for select to authenticated using (user_id = (select auth.uid()));
create policy owner_notifications on public.kernel_notifications to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.kernel_agents, public.kernel_memories, public.kernel_jobs, public.kernel_notifications from public, anon, authenticated;
grant select, insert, update, delete on public.kernel_agents, public.kernel_memories to authenticated;
grant select on public.kernel_jobs, public.kernel_notifications to authenticated;
grant update (read_at) on public.kernel_notifications to authenticated;
grant all on public.kernel_agents, public.kernel_memories, public.kernel_jobs, public.kernel_notifications to service_role;
create index kernel_agents_owner on public.kernel_agents(user_id);
create index kernel_memories_owner on public.kernel_memories(user_id);
create index kernel_jobs_owner on public.kernel_jobs(user_id);
create index kernel_notifications_owner on public.kernel_notifications(user_id);

create function public.kernel_consume_quota() returns boolean language plpgsql security definer set search_path = '' as $$
declare used integer; actor uuid := auth.uid();
begin
  if actor is null then return false; end if;
  insert into kernel_private.quota as q (user_id,window_start,used) values(actor,date_trunc('minute',now()),1)
  on conflict(user_id) do update set
    used = case when q.window_start = excluded.window_start then q.used+1 else 1 end,
    window_start = excluded.window_start returning q.used into used;
  return used <= 30;
end $$;

create function public.kernel_enqueue(agent uuid, prompt text, due timestamptz, zone text, dedupe text)
returns public.kernel_jobs language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); queued public.kernel_jobs; existing public.kernel_jobs;
begin
  if actor is null or not exists(select 1 from public.kernel_agents a where a.id=agent and a.user_id=actor) then raise exception 'Agent not available'; end if;
  if not exists(select 1 from pg_catalog.pg_timezone_names where name=zone) then raise exception 'Invalid timezone'; end if;
  -- Serialize submissions per user: quota cannot be bypassed with concurrent requests.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,0));
  select * into existing from public.kernel_jobs where user_id=actor and idempotency_key=dedupe;
  if found then
    if existing.agent_id<>agent or existing.prompt<>prompt then raise exception 'Idempotency key already used'; end if;
    return existing;
  end if;
  if (select count(*) from public.kernel_jobs where user_id=actor and status in ('queued','running','paused')) >= 50 then raise exception 'Active job limit'; end if;
  insert into public.kernel_jobs(user_id,agent_id,prompt,run_at,timezone,idempotency_key)
  values(actor,agent,prompt,coalesce(due,now()),zone,dedupe) returning * into queued;
  return queued;
end $$;

create function public.kernel_control_job(job uuid, action text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or action not in ('pause','resume','terminate') then return false; end if;
  update public.kernel_jobs set status=case action when 'pause' then 'paused' when 'resume' then 'queued' else 'terminated' end,
    lease_token=null,lease_until=null,updated_at=now()
  where id=job and user_id=auth.uid() and
    ((action='pause' and status in ('queued','running')) or (action='resume' and status='paused' and attempts<3) or (action='terminate' and status in ('queued','running','paused')));
  return found;
end $$;

-- Service-only worker functions. Browser clients cannot claim or finalize jobs.
create function public.kernel_claim_job() returns setof public.kernel_jobs language plpgsql security definer set search_path = '' as $$
begin
  with exhausted as (
    update public.kernel_jobs set status='failed',error='Worker retry budget exhausted',lease_token=null,lease_until=null,updated_at=now()
    where status='running' and lease_until<now() and attempts>=3 returning id,user_id
  )
  insert into public.kernel_notifications(user_id,job_id,title)
  select user_id,id,'Task failed' from exhausted on conflict(job_id) do nothing;
  return query
  update public.kernel_jobs j set status='running',attempts=j.attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '90 seconds',updated_at=now()
  where j.id=(select id from public.kernel_jobs where attempts<3 and
    ((status='queued' and run_at<=now()) or (status='running' and lease_until<now()))
    order by priority desc, run_at asc for update skip locked limit 1)
  returning j.*;
end $$;

create function public.kernel_finish_job(job uuid, lease uuid, output text, failure text) returns boolean language plpgsql security definer set search_path = '' as $$
declare finished public.kernel_jobs;
begin
  if length(coalesce(output,''))>262144 then raise exception 'Result too large'; end if;
  update public.kernel_jobs set
    status=case when failure is null then 'completed' when attempts>=3 then 'failed' else 'queued' end,
    result=case when failure is null then output else null end,error=left(failure,500),
    run_at=case when failure is not null then now()+make_interval(secs=>30*power(2,attempts)::integer) else run_at end,
    lease_token=null,lease_until=null,updated_at=now()
  where id=job and lease_token=lease and status='running' and lease_until>now() returning * into finished;
  if not found then return false; end if;
  if finished.status in ('completed','failed') then
    insert into public.kernel_notifications(user_id,job_id,title) values(finished.user_id,job,'Task '||finished.status) on conflict(job_id) do nothing;
  end if;
  return true;
end $$;

revoke all on function public.kernel_consume_quota(), public.kernel_enqueue(uuid,text,timestamptz,text,text), public.kernel_control_job(uuid,text), public.kernel_claim_job(), public.kernel_finish_job(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.kernel_consume_quota(), public.kernel_enqueue(uuid,text,timestamptz,text,text), public.kernel_control_job(uuid,text) to authenticated;
grant execute on function public.kernel_claim_job(), public.kernel_finish_job(uuid,uuid,text,text) to service_role;
commit;
