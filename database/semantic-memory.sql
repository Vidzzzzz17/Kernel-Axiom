begin;
create schema if not exists extensions;
create extension if not exists vector with schema extensions;
-- If vector is already installed in another schema, inspect and adapt this unapplied
-- migration before deployment. Never relocate an existing production extension blindly.
alter table public.kernel_memories add column agent_id uuid;
alter table public.kernel_memories add foreign key(agent_id,user_id) references public.kernel_agents(id,user_id) on delete cascade;
alter table public.kernel_memories add column embedding extensions.vector;
alter table public.kernel_memories add column embedding_model text;
alter table public.kernel_memories add column embedded_at timestamptz;
alter table public.kernel_memories add constraint memory_vector_bound check(embedding is null or extensions.vector_dims(embedding) between 1 and 3072);
create index kernel_memory_agent on public.kernel_memories(user_id,agent_id);

create function kernel_private.invalidate_memory_embedding() returns trigger language plpgsql set search_path='' as $$
begin
  if new.content is distinct from old.content then new.embedding:=null; new.embedding_model:=null; new.embedded_at:=null; end if;
  return new;
end $$;
create trigger kernel_memory_changed before update of content on public.kernel_memories for each row execute function kernel_private.invalidate_memory_embedding();

create function public.kernel_index_memory(memory uuid, owner uuid, expected_content text, value extensions.vector, model_key text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if extensions.vector_dims(value) not between 1 and 3072 or length(model_key)<>64 then raise exception 'Invalid embedding'; end if;
  update public.kernel_memories set embedding=value,embedding_model=model_key,embedded_at=now()
  where id=memory and user_id=owner and content=expected_content;
  return found;
end $$;

create function public.kernel_recall_memory(owner uuid, agent uuid, query_text text, query_vector extensions.vector default null, model_key text default null)
returns table(id uuid,category text,content text,score double precision)
language plpgsql security definer set search_path='' as $$
begin
  if length(query_text) not between 1 and 500 then raise exception 'Invalid query'; end if;
  if agent is not null and not exists(select 1 from public.kernel_agents where kernel_agents.id=agent and user_id=owner) then raise exception 'Agent owner mismatch'; end if;
  if query_vector is null then
    return query select m.id,m.category,m.content,ts_rank(m.search,websearch_to_tsquery('english',query_text))::double precision
    from public.kernel_memories m where m.user_id=owner and (m.agent_id is null or m.agent_id=agent) and m.search@@websearch_to_tsquery('english',query_text)
    order by 4 desc limit 8;
  else
    -- Exact, owner-filtered search supports multiple embedding dimensions without
    -- mixing providers. Add measured per-model indexes when dataset size warrants it.
    return query select m.id,m.category,m.content,(1-(m.embedding operator(extensions.<=>) query_vector))::double precision
    from public.kernel_memories m where m.user_id=owner and (m.agent_id is null or m.agent_id=agent)
      and m.embedding_model=model_key and extensions.vector_dims(m.embedding)=extensions.vector_dims(query_vector)
    order by m.embedding operator(extensions.<=>) query_vector limit 8;
  end if;
end $$;
revoke all on function public.kernel_index_memory(uuid,uuid,text,extensions.vector,text),public.kernel_recall_memory(uuid,uuid,text,extensions.vector,text) from public,anon,authenticated;
grant execute on function public.kernel_index_memory(uuid,uuid,text,extensions.vector,text),public.kernel_recall_memory(uuid,uuid,text,extensions.vector,text) to service_role;
commit;
