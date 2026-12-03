-- Synthetic roles and auth.uid() are provided by the isolated test harness.
-- Execute against a newly initialized disposable database only.
\set ON_ERROR_STOP on
insert into auth.users(id) values
 ('00000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000002'),
 ('00000000-0000-4000-8000-000000000003');
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
-- Include an unchanged task so the patch is below the production 75% history cutoff.
insert into public.todo_workspaces(user_id,state) values (auth.uid(),jsonb_build_object('version',2,'tasks',jsonb_build_array(jsonb_build_object('id','a','title','alpha'),jsonb_build_object('id','unchanged','title',repeat('fixture ',256)))));
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
insert into public.todo_workspaces(user_id,state) values (auth.uid(),'{"version":2,"tasks":[{"id":"b","title":"beta"}]}');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
do $$ declare n integer; result jsonb; begin
 if (select count(*) from public.todo_workspaces)<>1 or (select state->'tasks'->0->>'id' from public.todo_workspaces)<>'a' then raise exception 'read isolation';end if;
 update public.todo_workspaces set revision=revision+1 where user_id='00000000-0000-4000-8000-000000000002';
 get diagnostics n=row_count;if n<>0 then raise exception 'cross-account update';end if;
 begin
  insert into public.todo_workspaces(user_id,state) values ('00000000-0000-4000-8000-000000000003','{"version":2,"tasks":[]}');
  raise exception 'cross-account insert succeeded';
 exception when insufficient_privilege then null;end;
 begin
  update public.todo_workspaces set user_id='00000000-0000-4000-8000-000000000003',revision=revision+1;
  raise exception 'owner reassignment succeeded';
 exception when insufficient_privilege then null;end;
 begin
  delete from public.todo_workspaces;raise exception 'delete succeeded';
 exception when insufficient_privilege then null;end;
 begin
  update public.todo_workspaces set revision=revision+2;raise exception 'revision jump succeeded';
 exception when serialization_failure then null;end;
 result:=public.todo_apply_task_delta(1,'[{"id":"a","title":"alpha updated"}]');
 if result->>'revision' is distinct from '2' then raise exception 'owner delta failed';end if;
 if public.todo_apply_task_delta(1,'[{"id":"a","title":"stale"}]') is not null then raise exception 'stale delta applied';end if;
 begin
  perform public.todo_apply_task_delta(2,'[{"id":"a"},{"id":"a"}]');
  raise exception 'duplicate delta accepted';
 exception when invalid_parameter_value then null;end;
 result:=public.todo_read_task_deltas(1);
 if result->>'revision' is distinct from '2' or result->'patches'->0->'tasks'->0->>'title' is distinct from 'alpha updated' then raise exception 'delta history mismatch';end if;
 if (select revision from public.todo_workspaces)<>2 then raise exception 'rejected writes advanced revision';end if;
end $$;
select 'authenticated A: ownership, CAS, delta history and invalid writes passed' as result;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
do $$ begin
 if (select count(*) from public.todo_workspaces)<>1 or (select state->'tasks'->0->>'id' from public.todo_workspaces)<>'b' then raise exception 'B read isolation';end if;
 if public.todo_read_task_deltas(1) is not null then raise exception 'A history visible to B';end if;
 if (select revision from public.todo_workspaces)<>1 then raise exception 'A write affected B';end if;
end $$;
select 'authenticated B: own state and history isolated' as result;
select set_config('request.jwt.claim.sub','',false);
do $$ begin
 if (select count(*) from public.todo_workspaces)<>0 then raise exception 'missing uid reads data';end if;
 begin perform public.todo_apply_task_delta(1,'[{"id":"a"}]');raise exception 'missing uid RPC allowed';exception when insufficient_privilege then null;end;
 begin perform public.todo_read_task_deltas(1);raise exception 'missing uid read RPC allowed';exception when insufficient_privilege then null;end;
end $$;
select 'authenticated without uid: denied' as result;
reset role;
set role anon;
do $$ begin
 begin perform count(*) from public.todo_workspaces;raise exception 'anon table allowed';exception when insufficient_privilege then null;end;
 begin perform public.todo_apply_task_delta(1,'[{"id":"a"}]');raise exception 'anon write RPC allowed';exception when insufficient_privilege then null;end;
 begin perform public.todo_read_task_deltas(1);raise exception 'anon read RPC allowed';exception when insufficient_privilege then null;end;
end $$;
select 'anon: table and RPC denied' as result;
reset role;
