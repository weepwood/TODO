-- Fresh V3 schema; no legacy migration or live database access. Run only in a
-- dedicated development database until the complete application is ready.
BEGIN;
CREATE SCHEMA todo_v3;
REVOKE ALL ON SCHEMA todo_v3 FROM PUBLIC;
CREATE TABLE todo_v3.workspaces(
 id uuid PRIMARY KEY,
 head bigint NOT NULL DEFAULT 0 CHECK(head>=0),
 floor bigint NOT NULL DEFAULT 0 CHECK(floor>=0 AND floor<=head)
);
CREATE TABLE todo_v3.members(
 workspace_id uuid NOT NULL REFERENCES todo_v3.workspaces(id),
 user_id uuid NOT NULL, role text NOT NULL CHECK(role IN('owner','editor','reader')),
 PRIMARY KEY(workspace_id,user_id)
);
CREATE TABLE todo_v3.devices(
 workspace_id uuid NOT NULL,
 device_id uuid NOT NULL, user_id uuid NOT NULL,
 generation bigint NOT NULL DEFAULT 1 CHECK(generation>0), revoked boolean NOT NULL DEFAULT false, ack_cursor bigint NOT NULL DEFAULT 0 CHECK(ack_cursor>=0),
 PRIMARY KEY(workspace_id,device_id),
 FOREIGN KEY(workspace_id,user_id) REFERENCES todo_v3.members(workspace_id,user_id)
);
CREATE TABLE todo_v3.entity_ids(
 workspace_id uuid NOT NULL REFERENCES todo_v3.workspaces(id),
 id uuid NOT NULL, kind text NOT NULL CHECK(kind IN('list','task')),
 PRIMARY KEY(workspace_id,id), UNIQUE(workspace_id,id,kind)
);
CREATE TABLE todo_v3.lists(
 workspace_id uuid NOT NULL, id uuid NOT NULL,
 kind text GENERATED ALWAYS AS ('list'::text) STORED,
 name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 200 AND name ~ '[^[:space:]]'),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind)
);
CREATE TABLE todo_v3.tasks(
 workspace_id uuid NOT NULL,id uuid NOT NULL,
 kind text GENERATED ALWAYS AS ('task'::text) STORED,
 list_id uuid NOT NULL,
 title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 1000 AND title ~ '[^[:space:]]'),
 notes text NOT NULL CHECK(char_length(notes)<=100000),
 priority smallint NOT NULL CHECK(priority BETWEEN 0 AND 3),
 status text NOT NULL CHECK(status IN('pending','completed','deleted')),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 title_rev bigint NOT NULL DEFAULT 1 CHECK(title_rev BETWEEN 1 AND revision),notes_rev bigint NOT NULL DEFAULT 1 CHECK(notes_rev BETWEEN 1 AND revision),priority_rev bigint NOT NULL DEFAULT 1 CHECK(priority_rev BETWEEN 1 AND revision),lifecycle_rev bigint NOT NULL DEFAULT 1 CHECK(lifecycle_rev BETWEEN 1 AND revision),
 created_at timestamptz NOT NULL,updated_at timestamptz NOT NULL,completed_at timestamptz,deleted_at timestamptz,
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind),
 FOREIGN KEY(workspace_id,list_id) REFERENCES todo_v3.lists(workspace_id,id),
 CHECK(updated_at>=created_at AND (completed_at IS NULL OR completed_at BETWEEN created_at AND updated_at) AND (deleted_at IS NULL OR deleted_at BETWEEN created_at AND updated_at)),
 CHECK((status='pending' AND completed_at IS NULL AND deleted_at IS NULL) OR (status='completed' AND completed_at IS NOT NULL AND deleted_at IS NULL) OR (status='deleted' AND deleted_at IS NOT NULL))
);
CREATE INDEX tasks_by_list ON todo_v3.tasks(workspace_id,list_id,status,id);
CREATE TABLE todo_v3.receipts(
 workspace_id uuid NOT NULL,operation_id uuid NOT NULL,device_id uuid NOT NULL,
 generation bigint NOT NULL CHECK(generation>0),request jsonb NOT NULL,receipt jsonb NOT NULL,
 PRIMARY KEY(workspace_id,operation_id),
 FOREIGN KEY(workspace_id,device_id) REFERENCES todo_v3.devices(workspace_id,device_id)
);
CREATE TABLE todo_v3.commits(
 workspace_id uuid NOT NULL REFERENCES todo_v3.workspaces(id),cursor bigint NOT NULL CHECK(cursor>0),
 changes jsonb NOT NULL CHECK(jsonb_typeof(changes)='array' AND jsonb_array_length(changes) BETWEEN 1 AND 1000),
 PRIMARY KEY(workspace_id,cursor)
);
-- Private tables: no browser/anon/authenticated grant; only a trusted backend
-- role gets narrow privileges through explicit deployment configuration.
ALTER TABLE todo_v3.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.entity_ids ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.commits ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION todo_v3.exact(v jsonb,fields text[]) RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
 SELECT CASE WHEN jsonb_typeof(v)='object' THEN (SELECT count(*)=cardinality(fields) AND coalesce(bool_and(k=ANY(fields)),false) FROM jsonb_object_keys(v) k) ELSE false END
$$;
CREATE FUNCTION todo_v3.iso(v timestamptz) RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
 SELECT to_char(v AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;
CREATE FUNCTION todo_v3.list_json(r todo_v3.lists) RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path='' AS $$
 SELECT jsonb_build_object('kind','list','id',r.id,'workspaceId',r.workspace_id,'revision',r.revision::text,'name',r.name)
$$;
CREATE FUNCTION todo_v3.task_json(r todo_v3.tasks) RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path='' AS $$
 SELECT jsonb_build_object('kind','task','id',r.id,'workspaceId',r.workspace_id,'listId',r.list_id,'revision',r.revision::text,'title',r.title,'notes',r.notes,'priority',r.priority,'status',r.status,'createdAt',todo_v3.iso(r.created_at),'updatedAt',todo_v3.iso(r.updated_at),'completedAt',todo_v3.iso(r.completed_at),'deletedAt',todo_v3.iso(r.deleted_at))
$$;
CREATE FUNCTION todo_v3.authorize(actor uuid,w uuid,d uuid,g bigint,writing boolean) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM todo_v3.devices v JOIN todo_v3.members m ON m.workspace_id=v.workspace_id AND m.user_id=v.user_id
 WHERE v.workspace_id=w AND v.device_id=d AND v.user_id=actor AND v.generation=g AND NOT v.revoked AND (NOT writing OR m.role IN('owner','editor'))) THEN
  RAISE EXCEPTION 'device or membership unauthorized' USING ERRCODE='42501';
 END IF;
END $$;
-- All command endpoints require a verified actor supplied by a trusted backend.
-- Never expose these functions directly to an untrusted client with actor input.
CREATE FUNCTION todo_v3.push(actor uuid,op jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE w uuid;d uuid;o uuid;g bigint;h bigint;now_at timestamptz; c jsonb; typ text;target uuid; parent_list uuid; p jsonb; r todo_v3.tasks%ROWTYPE; l todo_v3.lists%ROWTYPE; prior todo_v3.receipts%ROWTYPE; status text:='accepted'; reason text; change jsonb; result jsonb; br bigint; entity_revision bigint; dep jsonb; dep_row todo_v3.receipts%ROWTYPE;
BEGIN
 IF NOT coalesce(todo_v3.exact(op,ARRAY['protocolVersion','workspaceId','deviceId','generation','operationId','predecessor','command']),false) OR op->'protocolVersion' IS DISTINCT FROM '1'::jsonb OR jsonb_typeof(op->'generation') IS DISTINCT FROM 'string' OR (op->>'generation') !~ '^[1-9][0-9]{0,18}$' THEN RAISE EXCEPTION 'invalid protocol' USING ERRCODE='22023'; END IF;
 w:=(op->>'workspaceId')::uuid;d:=(op->>'deviceId')::uuid;o:=(op->>'operationId')::uuid;g:=(op->>'generation')::bigint;
 IF op->>'workspaceId' IS DISTINCT FROM w::text OR op->>'deviceId' IS DISTINCT FROM d::text OR op->>'operationId' IS DISTINCT FROM o::text THEN RAISE EXCEPTION 'invalid identity'; END IF;
 -- Per-workspace lock serializes commit cursor allocation and revocation.
 SELECT head INTO h FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501'; END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,true);
 SELECT * INTO prior FROM todo_v3.receipts WHERE workspace_id=w AND operation_id=o;
 IF FOUND THEN
  IF prior.device_id<>d OR prior.generation<>g OR prior.request IS DISTINCT FROM op THEN RAISE EXCEPTION 'operation identity reused' USING ERRCODE='22023'; END IF;
  RETURN prior.receipt;
 END IF;
 c:=op->'command';typ:=c->>'type';target:=(c->>'id')::uuid;
 IF target IS NULL OR c->>'id' IS DISTINCT FROM target::text THEN RAISE EXCEPTION 'invalid entity identity'; END IF;
 dep:=op->'predecessor';
 IF dep IS DISTINCT FROM 'null'::jsonb THEN
  IF NOT coalesce(todo_v3.exact(dep,ARRAY['operationId','entityRevision']),false) OR jsonb_typeof(dep->'entityRevision') IS DISTINCT FROM 'string' OR dep->>'entityRevision' !~ '^[1-9][0-9]{0,18}$' OR dep->>'operationId'=o::text OR c->>'baseRevision' IS DISTINCT FROM dep->>'entityRevision' THEN RAISE EXCEPTION 'invalid predecessor';END IF;
  SELECT * INTO dep_row FROM todo_v3.receipts WHERE workspace_id=w AND operation_id=(dep->>'operationId')::uuid;
  IF NOT FOUND OR dep_row.device_id<>d OR dep_row.generation<>g OR dep_row.request->'command'->>'id' IS DISTINCT FROM target::text OR dep_row.receipt->>'status' IS DISTINCT FROM 'accepted' OR dep_row.receipt->>'entityRevision' IS DISTINCT FROM dep->>'entityRevision' THEN status:='conflict';reason:='predecessor-conflict';END IF;
 END IF;
 now_at:=date_trunc('milliseconds',clock_timestamp());
 IF reason IS NOT NULL THEN
  -- Immutable causal request failed: record a terminal receipt, never rebase.
  NULL;
 ELSIF typ='list.create' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','name']) OR jsonb_typeof(c->'name') IS DISTINCT FROM 'string' OR char_length(c->>'name') NOT BETWEEN 1 AND 200 OR c->>'name' !~ '[^[:space:]]' THEN RAISE EXCEPTION 'invalid list'; END IF;
  IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=target) THEN status:='conflict';reason:='identity-reserved';
  ELSE INSERT INTO todo_v3.entity_ids VALUES(w,target,'list'); INSERT INTO todo_v3.lists(workspace_id,id,name) VALUES(w,target,c->>'name') RETURNING * INTO l;change:=todo_v3.list_json(l);END IF;
 ELSIF typ='task.create' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','listId','title','notes','priority']) OR jsonb_typeof(c->'title') IS DISTINCT FROM 'string' OR char_length(c->>'title') NOT BETWEEN 1 AND 1000 OR c->>'title' !~ '[^[:space:]]' OR jsonb_typeof(c->'notes') IS DISTINCT FROM 'string' OR char_length(c->>'notes')>100000 OR jsonb_typeof(c->'priority') IS DISTINCT FROM 'number' OR c->>'priority' NOT IN('0','1','2','3') THEN RAISE EXCEPTION 'invalid task'; END IF;
  parent_list:=(c->>'listId')::uuid;
  IF parent_list IS NULL OR c->>'listId' IS DISTINCT FROM parent_list::text THEN RAISE EXCEPTION 'invalid list identity'; END IF;
  IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=target) THEN status:='conflict';reason:='identity-reserved';
  ELSIF NOT EXISTS(SELECT 1 FROM todo_v3.lists WHERE workspace_id=w AND id=parent_list) THEN status:='rejected';reason:='list-not-found';
  ELSE INSERT INTO todo_v3.entity_ids VALUES(w,target,'task'); INSERT INTO todo_v3.tasks(workspace_id,id,list_id,title,notes,priority,status,created_at,updated_at) VALUES(w,target,parent_list,c->>'title',c->>'notes',(c->>'priority')::smallint,'pending',now_at,now_at) RETURNING * INTO r;change:=todo_v3.task_json(r);END IF;
 ELSIF typ IN('task.edit','task.complete','task.delete','task.restore') THEN
  IF jsonb_typeof(c->'baseRevision') IS DISTINCT FROM 'string' OR c->>'baseRevision' !~ '^[1-9][0-9]{0,18}$' THEN RAISE EXCEPTION 'invalid base revision'; END IF;
  br:=(c->>'baseRevision')::bigint;
  IF typ='task.edit' THEN
   p:=c->'patch';
   IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','patch']) OR jsonb_typeof(p) IS DISTINCT FROM 'object' OR p='{}'::jsonb OR EXISTS(SELECT 1 FROM jsonb_object_keys(p) k WHERE k NOT IN('title','notes','priority')) OR (p?'title' AND (jsonb_typeof(p->'title') IS DISTINCT FROM 'string' OR char_length(p->>'title') NOT BETWEEN 1 AND 1000 OR p->>'title' !~ '[^[:space:]]')) OR (p?'notes' AND (jsonb_typeof(p->'notes') IS DISTINCT FROM 'string' OR char_length(p->>'notes')>100000)) OR (p?'priority' AND (jsonb_typeof(p->'priority') IS DISTINCT FROM 'number' OR p->>'priority' NOT IN('0','1','2','3'))) THEN RAISE EXCEPTION 'invalid edit'; END IF;
  ELSIF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision']) THEN RAISE EXCEPTION 'invalid lifecycle'; END IF;
  SELECT * INTO r FROM todo_v3.tasks WHERE workspace_id=w AND id=target;
  IF NOT FOUND THEN status:='rejected';reason:='task-not-found';
  ELSIF br>r.revision OR (r.revision<>br AND typ<>'task.edit') THEN status:='conflict';reason:='revision-conflict';
  ELSIF typ='task.edit' AND r.revision>br AND r.lifecycle_rev>br THEN status:='conflict';reason:='lifecycle-conflict';
  ELSIF typ='task.edit' AND r.revision>br AND ((p?'title' AND r.title_rev>br) OR (p?'notes' AND r.notes_rev>br) OR (p?'priority' AND r.priority_rev>br)) THEN status:='conflict';reason:='field-conflict';
  ELSIF (typ='task.edit' AND r.status='deleted') OR (typ='task.complete' AND r.status='deleted') OR (typ='task.restore' AND r.status<>'deleted') THEN status:='conflict';reason:='lifecycle-conflict';
  ELSE
   now_at:=greatest(now_at,r.updated_at);
   IF typ='task.edit' THEN
    IF (coalesce(p->>'title',r.title),coalesce(p->>'notes',r.notes),coalesce((p->>'priority')::smallint,r.priority)) IS DISTINCT FROM (r.title,r.notes,r.priority) THEN
     UPDATE todo_v3.tasks SET title_rev=CASE WHEN p?'title' AND p->>'title' IS DISTINCT FROM r.title THEN revision+1 ELSE title_rev END,notes_rev=CASE WHEN p?'notes' AND p->>'notes' IS DISTINCT FROM r.notes THEN revision+1 ELSE notes_rev END,priority_rev=CASE WHEN p?'priority' AND (p->>'priority')::smallint IS DISTINCT FROM r.priority THEN revision+1 ELSE priority_rev END,title=coalesce(p->>'title',r.title),notes=coalesce(p->>'notes',r.notes),priority=coalesce((p->>'priority')::smallint,r.priority),revision=revision+1,updated_at=now_at WHERE workspace_id=w AND id=target RETURNING * INTO r;change:=todo_v3.task_json(r);
    END IF;
   ELSIF typ='task.complete' AND r.status='pending' THEN
    UPDATE todo_v3.tasks SET status='completed',completed_at=now_at,lifecycle_rev=revision+1,revision=revision+1,updated_at=now_at WHERE workspace_id=w AND id=target RETURNING * INTO r;change:=todo_v3.task_json(r);
   ELSIF typ='task.delete' AND r.status<>'deleted' THEN
    UPDATE todo_v3.tasks SET status='deleted',deleted_at=now_at,lifecycle_rev=revision+1,revision=revision+1,updated_at=now_at WHERE workspace_id=w AND id=target RETURNING * INTO r;change:=todo_v3.task_json(r);
   ELSIF typ='task.restore' THEN
    UPDATE todo_v3.tasks SET status=CASE WHEN completed_at IS NULL THEN 'pending' ELSE 'completed' END,deleted_at=NULL,lifecycle_rev=revision+1,revision=revision+1,updated_at=now_at WHERE workspace_id=w AND id=target RETURNING * INTO r;change:=todo_v3.task_json(r);
   END IF;
  END IF;
 ELSE RAISE EXCEPTION 'unsupported command' USING ERRCODE='22023';
 END IF;
 IF change IS NOT NULL THEN
  h:=h+1; UPDATE todo_v3.workspaces SET head=h WHERE id=w;
  INSERT INTO todo_v3.commits VALUES(w,h,jsonb_build_array(change));
 END IF;
 IF status='accepted' THEN
  IF typ='list.create' THEN entity_revision:=l.revision;ELSE entity_revision:=r.revision;END IF;
 END IF;
 result:=jsonb_build_object('workspaceId',w,'deviceId',d,'generation',g::text,'operationId',o,'status',status,'cursor',h::text,'reason',reason,'entityRevision',entity_revision::text);
 INSERT INTO todo_v3.receipts VALUES(w,o,d,g,op,result);
 RETURN result;
END $$;
CREATE FUNCTION todo_v3.bootstrap(actor uuid,w uuid,d uuid,g bigint) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h bigint; rows jsonb;
BEGIN
 SELECT head INTO h FROM todo_v3.workspaces WHERE id=w FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,false);
 SELECT coalesce(jsonb_agg(body ORDER BY id),'[]'::jsonb) INTO rows FROM (
 SELECT id,todo_v3.list_json(l) body FROM todo_v3.lists l WHERE workspace_id=w
 UNION ALL SELECT id,todo_v3.task_json(t) FROM todo_v3.tasks t WHERE workspace_id=w) q;
 RETURN jsonb_build_object('workspaceId',w,'cursor',h::text,'rows',rows);
END $$;
CREATE FUNCTION todo_v3.pull(actor uuid,w uuid,d uuid,g bigint,after_cursor bigint,page_size integer) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h bigint;f bigint; frames jsonb;
BEGIN
 SELECT head,floor INTO h,f FROM todo_v3.workspaces WHERE id=w FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,false);
 IF after_cursor IS NULL OR after_cursor<0 OR after_cursor>h OR page_size IS NULL OR page_size NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid pull'; END IF;
 IF after_cursor<f THEN RETURN jsonb_build_object('status','reset-required','head',h::text);END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('workspaceId',w,'from',(cursor-1)::text,'to',cursor::text,'changes',changes) ORDER BY cursor),'[]'::jsonb) INTO frames FROM (SELECT cursor,changes FROM todo_v3.commits WHERE workspace_id=w AND cursor>after_cursor ORDER BY cursor LIMIT page_size) p;
 RETURN jsonb_build_object('status','ok','head',h::text,'commits',frames);
END $$;
-- Idempotent registration. A supplied workspace ID grants no membership.
CREATE FUNCTION todo_v3.handshake(actor uuid,w uuid,d uuid,create_workspace boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE inserted integer;list_id uuid;existing todo_v3.devices%ROWTYPE;g bigint;
BEGIN
 IF actor IS NULL OR w IS NULL OR d IS NULL OR create_workspace IS NULL THEN RAISE EXCEPTION 'invalid handshake' USING ERRCODE='22023';END IF;
 IF create_workspace THEN
  INSERT INTO todo_v3.workspaces(id) VALUES(w) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted=ROW_COUNT;
  IF inserted=1 THEN
   INSERT INTO todo_v3.members VALUES(w,actor,'owner');
   list_id:=gen_random_uuid();
   INSERT INTO todo_v3.entity_ids VALUES(w,list_id,'list');
   INSERT INTO todo_v3.lists(workspace_id,id,name) VALUES(w,list_id,'Inbox');
  END IF;
 END IF;
 PERFORM 1 FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM todo_v3.members WHERE workspace_id=w AND user_id=actor) THEN RAISE EXCEPTION 'device or membership unauthorized' USING ERRCODE='42501';END IF;
 SELECT * INTO existing FROM todo_v3.devices WHERE workspace_id=w AND device_id=d;
 IF FOUND THEN
  IF existing.user_id<>actor OR existing.revoked THEN RAISE EXCEPTION 'device or membership unauthorized' USING ERRCODE='42501';END IF;
  g:=existing.generation;
 ELSE
  INSERT INTO todo_v3.devices(workspace_id,device_id,user_id) VALUES(w,d,actor) RETURNING generation INTO g;
 END IF;
 RETURN jsonb_build_object('protocolVersion',1,'workspaceId',w,'deviceId',d,'generation',g::text);
END $$;
CREATE FUNCTION todo_v3.ack(actor uuid,w uuid,d uuid,g bigint,confirmed bigint) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h bigint;
BEGIN
 SELECT head INTO h FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,false);
 IF confirmed IS NULL OR confirmed<0 OR confirmed>h THEN RAISE EXCEPTION 'invalid acknowledgement';END IF;
 UPDATE todo_v3.devices SET ack_cursor=greatest(ack_cursor,confirmed) WHERE workspace_id=w AND device_id=d;
END $$;
CREATE FUNCTION todo_v3.revoke_device(actor uuid,w uuid,d uuid,g bigint,target uuid) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown workspace' USING ERRCODE='42501';END IF;
 PERFORM todo_v3.authorize(actor,w,d,g,true);
 IF NOT EXISTS(SELECT 1 FROM todo_v3.members WHERE workspace_id=w AND user_id=actor AND role='owner') THEN RAISE EXCEPTION 'device or membership unauthorized' USING ERRCODE='42501';END IF;
 UPDATE todo_v3.devices SET revoked=true WHERE workspace_id=w AND device_id=target;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown device';END IF;
END $$;
-- Maintenance is owner-only, not granted to the request-serving role.
-- Keep all receipts until an explicit retention/identity policy is implemented.
CREATE FUNCTION todo_v3.compact(w uuid,through_cursor bigint) RETURNS bigint LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE h bigint;f bigint;cut bigint;
BEGIN
 SELECT head,floor INTO h,f FROM todo_v3.workspaces WHERE id=w FOR UPDATE;
 IF NOT FOUND OR through_cursor IS NULL OR through_cursor<0 OR through_cursor>h THEN RAISE EXCEPTION 'invalid compaction';END IF;
 SELECT greatest(f,least(through_cursor,coalesce(min(ack_cursor),h))) INTO cut FROM todo_v3.devices WHERE workspace_id=w AND NOT revoked;
 DELETE FROM todo_v3.commits WHERE workspace_id=w AND cursor<=cut;
 UPDATE todo_v3.workspaces SET floor=cut WHERE id=w;RETURN cut;
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA todo_v3 FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA todo_v3 FROM PUBLIC;
COMMIT;
