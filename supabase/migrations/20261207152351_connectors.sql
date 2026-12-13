begin;
create table public.kernel_connections (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check(provider='github'),
  account_label text not null check(length(account_label) between 1 and 100),
  scopes text not null,
  connected_at timestamptz not null default now(),
  primary key(user_id,provider)
);
alter table public.kernel_connections enable row level security;
create policy owner_connection_read on public.kernel_connections for select to authenticated using(user_id=(select auth.uid()));
revoke all on public.kernel_connections from public,anon,authenticated;
grant select on public.kernel_connections to authenticated;
grant all on public.kernel_connections to service_role;
create table kernel_private.connector_tokens (
  user_id uuid not null,
  provider text not null,
  ciphertext text not null check(length(ciphertext) between 40 and 32768),
  primary key(user_id,provider),
  foreign key(user_id,provider) references public.kernel_connections(user_id,provider) on delete cascade
);
create table kernel_private.oauth_states (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state_hash text not null unique check(length(state_hash)=64),
  verifier_ciphertext text not null,
  expires_at timestamptz not null,
  consumed boolean not null default false
);
create table public.kernel_connector_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check(kind in ('connected','disconnected')),
  provider text not null,
  created_at timestamptz not null default now()
);
alter table public.kernel_connector_events enable row level security;
create policy owner_connector_event_read on public.kernel_connector_events for select to authenticated using(user_id=(select auth.uid()));
revoke all on public.kernel_connector_events from public,anon,authenticated;
grant select on public.kernel_connector_events to authenticated;
grant all on public.kernel_connector_events to service_role;
create index kernel_connector_event_owner on public.kernel_connector_events(user_id,created_at desc);
revoke all on kernel_private.connector_tokens,kernel_private.oauth_states from public,anon,authenticated;

create function public.kernel_oauth_begin(owner uuid, state_hash text, verifier text) returns void language plpgsql security definer set search_path='' as $$
begin
  delete from kernel_private.oauth_states where expires_at<now();
  insert into kernel_private.oauth_states(user_id,state_hash,verifier_ciphertext,expires_at) values(owner,state_hash,verifier,now()+interval '10 minutes')
  on conflict(user_id) do update set state_hash=excluded.state_hash,verifier_ciphertext=excluded.verifier_ciphertext,expires_at=excluded.expires_at,consumed=false;
end $$;
create function public.kernel_oauth_consume(owner uuid, state_hash text) returns text language plpgsql security definer set search_path='' as $$
declare ciphertext text;
begin
  update kernel_private.oauth_states s set consumed=true where s.user_id=owner and s.state_hash=kernel_oauth_consume.state_hash and s.expires_at>now() and not s.consumed returning verifier_ciphertext into ciphertext;
  return ciphertext;
end $$;
create function public.kernel_connect_github(owner uuid, label text, scopes text, ciphertext text, state_hash text) returns void language plpgsql security definer set search_path='' as $$
begin
  delete from kernel_private.oauth_states s where s.user_id=owner and s.state_hash=kernel_connect_github.state_hash and s.expires_at>now() and s.consumed;
  if not found then raise exception 'OAuth request cancelled or expired'; end if;
  insert into public.kernel_connections(user_id,provider,account_label,scopes) values(owner,'github',label,scopes)
  on conflict(user_id,provider) do update set account_label=excluded.account_label,scopes=excluded.scopes,connected_at=now();
  insert into kernel_private.connector_tokens(user_id,provider,ciphertext) values(owner,'github',ciphertext)
  on conflict(user_id,provider) do update set ciphertext=excluded.ciphertext;
  insert into public.kernel_connector_events(user_id,kind,provider) values(owner,'connected','github');
end $$;
create function public.kernel_connector_token(owner uuid, provider text) returns text language sql security definer set search_path='' as $$
  select t.ciphertext from kernel_private.connector_tokens t where t.user_id=owner and t.provider=kernel_connector_token.provider;
$$;
create function public.kernel_disconnect_github(owner uuid) returns void language plpgsql security definer set search_path='' as $$
begin
  delete from public.kernel_connections where user_id=owner and provider='github';
  delete from kernel_private.oauth_states where user_id=owner;
  insert into public.kernel_connector_events(user_id,kind,provider) values(owner,'disconnected','github');
end $$;
revoke all on function public.kernel_oauth_begin(uuid,text,text),public.kernel_oauth_consume(uuid,text),public.kernel_connect_github(uuid,text,text,text,text),public.kernel_connector_token(uuid,text),public.kernel_disconnect_github(uuid) from public,anon,authenticated;
grant execute on function public.kernel_oauth_begin(uuid,text,text),public.kernel_oauth_consume(uuid,text),public.kernel_connect_github(uuid,text,text,text,text),public.kernel_connector_token(uuid,text),public.kernel_disconnect_github(uuid) to service_role;
alter table public.kernel_agents drop constraint kernel_allowed_tools;
alter table public.kernel_agents add constraint kernel_allowed_tools check (
  allowed_tools <@ array['web_search','read_web','memory_search','memory_save','agents_list','delegate_task','task_results','github_repositories']::text[]
);
create or replace function public.kernel_prepare_tool(job uuid, lease uuid, slot text, tool text, args jsonb) returns public.kernel_tool_calls
language plpgsql security definer set search_path='' as $$
declare j public.kernel_jobs; c public.kernel_tool_calls; permission text[]; needs_consent boolean;
begin
  j := public.kernel_guard_job(job,lease);
  select allowed_tools into permission from public.kernel_agents where id=j.agent_id and user_id=j.user_id;
  if tool not in ('plan','review','finish') and not(tool=any(permission)) then raise exception 'Tool permission denied'; end if;
  if tool not in ('plan','review','finish','web_search','read_web','memory_search','memory_save','agents_list','delegate_task','task_results','github_repositories') then raise exception 'Unknown tool'; end if;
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


commit;
