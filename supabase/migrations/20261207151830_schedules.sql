begin;
create table public.kernel_schedules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  agent_id uuid not null,
  name text not null check(length(name) between 1 and 80),
  prompt text not null check(length(prompt) between 1 and 16000),
  config jsonb not null check(jsonb_typeof(config)='object' and octet_length(config::text)<8192),
  enabled boolean not null default true,
  next_run timestamptz not null,
  retry_at timestamptz not null default now(),
  lease_token uuid, lease_until timestamptz,
  attempts integer not null default 0,
  fingerprint text, matched boolean not null default false,
  last_error text, created_at timestamptz not null default now(),
  foreign key(agent_id,user_id) references public.kernel_agents(id,user_id) on delete cascade,
  unique(id,user_id)
);
create index kernel_schedule_due on public.kernel_schedules(next_run) where enabled;
create index kernel_schedule_owner on public.kernel_schedules(user_id);
alter table public.kernel_schedules enable row level security;
create policy owner_schedule_read on public.kernel_schedules for select to authenticated using(user_id=(select auth.uid()));
revoke all on public.kernel_schedules from public,anon,authenticated;
grant select on public.kernel_schedules to authenticated;
grant all on public.kernel_schedules to service_role;
alter table public.kernel_jobs add column schedule_id uuid references public.kernel_schedules(id) on delete set null;
alter table public.kernel_notifications alter column job_id drop not null;
alter table public.kernel_notifications add column schedule_id uuid references public.kernel_schedules(id) on delete cascade;
alter table public.kernel_notifications add constraint notification_target check(num_nonnulls(job_id,schedule_id)=1);
create unique index kernel_schedule_notification on public.kernel_notifications(schedule_id);

create function public.kernel_create_schedule(agent uuid, label text, task text, configuration jsonb, due timestamptz) returns public.kernel_schedules
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); s public.kernel_schedules;
begin
  if actor is null or not exists(select 1 from public.kernel_agents where id=agent and user_id=actor) then raise exception 'Agent not available'; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,0));
  if (select count(*) from public.kernel_schedules where user_id=actor)>=25 then raise exception 'Schedule limit reached'; end if;
  if not exists(select 1 from pg_catalog.pg_timezone_names where name=configuration->>'timezone') then raise exception 'Invalid timezone'; end if;
  if coalesce(configuration->>'frequency','') not in ('daily','weekly','interval') or coalesce((configuration->>'interval_minutes')::integer,0) not between 15 and 40320 then raise exception 'Invalid frequency'; end if;
  if coalesce(configuration->'condition'->>'kind','') not in ('always','page_changed','page_contains') then raise exception 'Invalid condition'; end if;
  if configuration->'condition'->>'kind'<>'always' and not exists(select 1 from public.kernel_agents where id=agent and 'read_web'=any(allowed_tools)) then raise exception 'Website monitoring requires read_web permission'; end if;
  if due is null or due<now() or due>now()+interval '29 days' then raise exception 'Invalid next run'; end if;
  insert into public.kernel_schedules(user_id,agent_id,name,prompt,config,next_run) values(actor,agent,label,task,configuration,due) returning * into s;
  return s;
end $$;

create function public.kernel_control_schedule(schedule uuid, action text) returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or action is null or action not in ('pause','resume','delete') then return false; end if;
  if action='delete' then delete from public.kernel_schedules where id=schedule and user_id=auth.uid(); return found; end if;
  update public.kernel_schedules set enabled=(action='resume'),lease_token=null,lease_until=null,attempts=0,retry_at=now() where id=schedule and user_id=auth.uid();
  return found;
end $$;

create function public.kernel_claim_schedule() returns setof public.kernel_schedules language plpgsql security definer set search_path='' as $$
begin
  with exhausted as (
    update public.kernel_schedules set enabled=false,lease_token=null,lease_until=null,last_error='Schedule retry budget exhausted'
    where enabled and attempts>=3 and (lease_until is null or lease_until<now()) returning id,user_id
  ) insert into public.kernel_notifications(user_id,schedule_id,title) select user_id,id,'Schedule paused after repeated failures' from exhausted
    on conflict(schedule_id) do update set title=excluded.title,read_at=null;
  return query update public.kernel_schedules s set lease_token=gen_random_uuid(),lease_until=now()+interval '90 seconds',attempts=attempts+1
  where id=(select id from public.kernel_schedules where enabled and next_run<=now() and retry_at<=now() and attempts<3 and (lease_until is null or lease_until<now()) order by next_run for update skip locked limit 1)
  returning s.*;
end $$;

create function public.kernel_finish_schedule(schedule uuid, lease uuid, next_due timestamptz, should_run boolean, observed_fingerprint text, observed_match boolean, failure text) returns boolean
language plpgsql security definer set search_path='' as $$
declare s public.kernel_schedules; new_job uuid;
begin
  select * into s from public.kernel_schedules where id=schedule and lease_token=lease and lease_until>clock_timestamp() and enabled for update;
  if not found then return false; end if;
  if failure is not null then
    update public.kernel_schedules set enabled=attempts<3,lease_token=null,lease_until=null,last_error=left(failure,500),retry_at=now()+make_interval(secs=>30*power(2,attempts)::integer) where id=schedule;
    if s.attempts>=3 then
      insert into public.kernel_notifications(user_id,schedule_id,title) values(s.user_id,s.id,'Schedule paused after repeated failures') on conflict(schedule_id) do update set title=excluded.title,read_at=null;
    end if;
    return true;
  end if;
  if next_due is null or next_due<=now() or next_due<=s.next_run then raise exception 'Schedule must advance'; end if;
  if s.config->'condition'->>'kind'<>'always' and not exists(select 1 from public.kernel_agents where id=s.agent_id and user_id=s.user_id and 'read_web'=any(allowed_tools)) then raise exception 'Monitoring permission revoked'; end if;
  if should_run then
    insert into public.kernel_jobs(user_id,agent_id,prompt,timezone,idempotency_key,schedule_id)
    values(s.user_id,s.agent_id,s.prompt,s.config->>'timezone','schedule:'||s.id||':'||extract(epoch from s.next_run)::text,s.id)
    on conflict(user_id,idempotency_key) do nothing returning id into new_job;
  end if;
  update public.kernel_schedules set next_run=next_due,retry_at=now(),attempts=0,lease_token=null,lease_until=null,fingerprint=observed_fingerprint,matched=observed_match,last_error=null where id=schedule;
  return true;
end $$;
revoke all on function public.kernel_create_schedule(uuid,text,text,jsonb,timestamptz),public.kernel_control_schedule(uuid,text),public.kernel_claim_schedule(),public.kernel_finish_schedule(uuid,uuid,timestamptz,boolean,text,boolean,text) from public,anon,authenticated;
grant execute on function public.kernel_create_schedule(uuid,text,text,jsonb,timestamptz),public.kernel_control_schedule(uuid,text) to authenticated;
grant execute on function public.kernel_claim_schedule(),public.kernel_finish_schedule(uuid,uuid,timestamptz,boolean,text,boolean,text) to service_role;
commit;
