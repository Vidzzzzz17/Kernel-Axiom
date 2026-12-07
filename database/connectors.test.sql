begin;
insert into auth.users(id) values('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
set local role service_role;
select public.kernel_oauth_begin('00000000-0000-4000-8000-000000000001',repeat('a',64),'encrypted-verifier-fixture');
do $$ begin
  if public.kernel_oauth_consume('00000000-0000-4000-8000-000000000002',repeat('a',64)) is not null then raise exception 'Other account consumed OAuth state'; end if;
  if public.kernel_oauth_consume('00000000-0000-4000-8000-000000000001',repeat('a',64))<>'encrypted-verifier-fixture' then raise exception 'State not available'; end if;
  if public.kernel_oauth_consume('00000000-0000-4000-8000-000000000001',repeat('a',64)) is not null then raise exception 'State replay'; end if;
end $$;
select public.kernel_connect_github('00000000-0000-4000-8000-000000000001','octocat','read:user',repeat('x',80),repeat('a',64));
reset role;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
do $$ begin
  if (select count(*) from public.kernel_connections)<>1 then raise exception 'Owner cannot see connection'; end if;
  if (select count(*) from public.kernel_connector_events)<>1 then raise exception 'Connection audit missing'; end if;
  begin
    perform public.kernel_connector_token(auth.uid(),'github'); raise exception 'Browser read token';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from kernel_private.connector_tokens; raise exception 'Browser read private token table';
  exception when insufficient_privilege then null; end;
  begin
    update public.kernel_connections set account_label='forged'; raise exception 'Browser forged connection';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
do $$ begin
  if exists(select 1 from public.kernel_connections) or exists(select 1 from public.kernel_connector_events) then raise exception 'Connection metadata leaked'; end if;
end $$;
reset role;
set local role service_role;
select public.kernel_oauth_begin('00000000-0000-4000-8000-000000000001',repeat('b',64),'new-encrypted-verifier');
select public.kernel_oauth_consume('00000000-0000-4000-8000-000000000001',repeat('b',64));
select public.kernel_disconnect_github('00000000-0000-4000-8000-000000000001');
do $$ begin
  if public.kernel_connector_token('00000000-0000-4000-8000-000000000001','github') is not null then raise exception 'Disconnect retained token'; end if;
  begin
    perform public.kernel_connect_github('00000000-0000-4000-8000-000000000001','octocat','read:user',repeat('x',80),repeat('b',64));
    raise exception 'In-flight callback resurrected disconnected account';
  exception when raise_exception then if sqlerrm<>'OAuth request cancelled or expired' then raise; end if; end;
end $$;
reset role;
select public.kernel_oauth_begin('00000000-0000-4000-8000-000000000001',repeat('c',64),'expired-verifier');
update kernel_private.oauth_states set expires_at=now()-interval '1 second';
do $$ begin
  if public.kernel_oauth_consume('00000000-0000-4000-8000-000000000001',repeat('c',64)) is not null then raise exception 'Expired OAuth state consumed'; end if;
end $$;
rollback;
