-- Real PostgreSQL integration tests. No inference or OAuth provider is simulated here.
begin;
insert into auth.users(id) values('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
insert into public.kernel_agents(id,user_id,name,instructions,allowed_tools) values
('10000000-0000-4000-8000-000000000001',auth.uid(),'Planner','Research',array['web_search','memory_save','delegate_task','task_results']),
('10000000-0000-4000-8000-000000000002',auth.uid(),'Researcher','Research',array['web_search']);
select public.kernel_enqueue('10000000-0000-4000-8000-000000000001','Research a topic',now(),'UTC','runtime-test');
reset role;
set local role service_role;
do $$ declare j public.kernel_jobs; c public.kernel_tool_calls; begin
  select * into j from public.kernel_claim_job();
  c := public.kernel_prepare_tool(j.id,j.lease_token,'1:0','memory_save','{"category":"preference","content":"Private preference"}');
  if c.status<>'pending' then raise exception 'Write did not require approval'; end if;
  begin
    perform public.kernel_execute_write(j.id,j.lease_token,c.id); raise exception 'Unapproved side effect executed';
  exception when raise_exception then if sqlerrm<>'Exact action is not approved' then raise; end if; end;
  begin
    perform public.kernel_prepare_tool(j.id,j.lease_token,'1:0','memory_save','{"category":"preference","content":"Changed content"}'); raise exception 'Arguments changed';
  exception when raise_exception then if sqlerrm<>'Tool arguments changed after preparation' then raise; end if; end;
  begin
    perform public.kernel_prepare_tool(j.id,j.lease_token,'1:1','run_shell','{}'); raise exception 'Unknown tool authorized';
  exception when raise_exception then if sqlerrm<>'Tool permission denied' then raise; end if; end;
  perform public.kernel_checkpoint_job(j.id,j.lease_token,'{"version":1,"stage":"awaiting"}',1,'approval');
  if exists(select 1 from public.kernel_claim_job()) then raise exception 'Approval task claimed early'; end if;
end $$;
reset role;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
do $$ begin
  if exists(select 1 from public.kernel_tool_calls) or exists(select 1 from public.kernel_job_events) then raise exception 'Audit data leaked'; end if;
  begin
    perform public.kernel_execute_write(gen_random_uuid(),gen_random_uuid(),gen_random_uuid()); raise exception 'User executed service write';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ declare c public.kernel_tool_calls; begin
  select * into c from public.kernel_tool_calls limit 1;
  if public.kernel_decide_tool(c.id,'approve') then raise exception 'Other account approved action'; end if;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
do $$ declare c public.kernel_tool_calls; begin
  select * into c from public.kernel_tool_calls limit 1;
  if not public.kernel_decide_tool(c.id,'approve') then raise exception 'Owner could not approve'; end if;
  if public.kernel_decide_tool(c.id,'approve') then raise exception 'Approval replay succeeded'; end if;
  begin
    update public.kernel_tool_calls set arguments='{}' where id=c.id; raise exception 'User mutated approved intent';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role service_role;
do $$ declare j public.kernel_jobs; c public.kernel_tool_calls; first_receipt jsonb; begin
  select * into j from public.kernel_claim_job();
  if j.checkpoint->>'stage'<>'awaiting' or j.turns<>1 then raise exception 'Checkpoint lost on approval resume'; end if;
  select * into c from public.kernel_tool_calls where job_id=j.id limit 1;
  first_receipt := public.kernel_execute_write(j.id,j.lease_token,c.id);
  if public.kernel_execute_write(j.id,j.lease_token,c.id)<>first_receipt then raise exception 'Receipt recovery changed'; end if;
  if (select count(*) from public.kernel_memories)<>1 then raise exception 'Write repeated'; end if;
  c := public.kernel_prepare_tool(j.id,j.lease_token,'2:0','delegate_task','{"agent_id":"10000000-0000-4000-8000-000000000002","prompt":"Check a source"}');
  perform public.kernel_checkpoint_job(j.id,j.lease_token,'{"version":1,"stage":"delegating"}',2,'approval');
end $$;
reset role;
set local role authenticated;
do $$ declare c public.kernel_tool_calls; begin
  select * into c from public.kernel_tool_calls where status='pending';
  perform public.kernel_decide_tool(c.id,'approve');
end $$;
reset role;
set local role service_role;
do $$ declare j public.kernel_jobs; c public.kernel_tool_calls; delegated_result jsonb; begin
  select * into j from public.kernel_claim_job();
  select * into c from public.kernel_tool_calls where job_id=j.id and name='delegate_task';
  delegated_result := public.kernel_execute_write(j.id,j.lease_token,c.id);
  perform public.kernel_execute_write(j.id,j.lease_token,c.id);
  if (select count(*) from public.kernel_jobs where parent_id=j.id)<>1 then raise exception 'Delegation duplicated'; end if;
  if not exists(select 1 from public.kernel_jobs where id=(delegated_result->>'job_id')::uuid and user_id=j.user_id and root_id=j.id and depth=1) then raise exception 'Delegation ownership lost'; end if;
  perform public.kernel_checkpoint_job(j.id,j.lease_token,'{"version":1,"stage":"waiting_children"}',2,'children');
  if (select run_at<=now() from public.kernel_jobs where id=j.id) then raise exception 'Child wait spins immediately'; end if;
end $$;
reset role;
set local role authenticated;
do $$ declare j public.kernel_jobs; begin
  select * into j from public.kernel_jobs where parent_id is null;
  if not public.kernel_control_job(j.id,'terminate') then raise exception 'Could not terminate parent'; end if;
end $$;
reset role;
set local role service_role;
do $$ declare j public.kernel_jobs; begin
  select * into j from public.kernel_jobs where parent_id is null;
  begin
    perform public.kernel_guard_job(j.id,gen_random_uuid()); raise exception 'Terminated worker stayed authorized';
  exception when raise_exception then if sqlerrm<>'Job lease is not active' then raise; end if; end;
end $$;
rollback;
