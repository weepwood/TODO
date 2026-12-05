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
 id uuid NOT NULL, kind text NOT NULL CHECK(kind IN('list','task','folder','tag','section','checklist','reminder')),
 PRIMARY KEY(workspace_id,id), UNIQUE(workspace_id,id,kind)
);
CREATE TABLE todo_v3.folders(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('folder'::text) STORED,
 name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 200 AND name ~ '[^[:space:]]'),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind)
);
CREATE TABLE todo_v3.tags(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('tag'::text) STORED,
 name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 200 AND name ~ '[^[:space:]]'),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind)
);
CREATE TABLE todo_v3.lists(
 workspace_id uuid NOT NULL, id uuid NOT NULL,
 kind text GENERATED ALWAYS AS ('list'::text) STORED,
 folder_id uuid,
 FOREIGN KEY(workspace_id,folder_id) REFERENCES todo_v3.folders(workspace_id,id),
 name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 200 AND name ~ '[^[:space:]]'),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind)
);
CREATE TABLE todo_v3.sections(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('section'::text) STORED,list_id uuid NOT NULL,
 name text NOT NULL CHECK(char_length(name) BETWEEN 1 AND 200 AND name ~ '[^[:space:]]'),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),PRIMARY KEY(workspace_id,id),UNIQUE(workspace_id,list_id,id),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind),
 FOREIGN KEY(workspace_id,list_id) REFERENCES todo_v3.lists(workspace_id,id)
);
CREATE TABLE todo_v3.tasks(
 workspace_id uuid NOT NULL,id uuid NOT NULL,
 kind text GENERATED ALWAYS AS ('task'::text) STORED,
 list_id uuid NOT NULL,section_id uuid,parent_id uuid,
 sort_key text COLLATE "C" NOT NULL DEFAULT '7fffffffffffffff' CHECK(sort_key ~ '^[0-9a-f]{16}$' AND sort_key NOT IN('0000000000000000','ffffffffffffffff')),
 start_value jsonb NOT NULL DEFAULT 'null'::jsonb,deadline_value jsonb NOT NULL DEFAULT 'null'::jsonb,
 duration_minutes integer NOT NULL DEFAULT 30 CHECK(duration_minutes BETWEEN 1 AND 10080),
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
 FOREIGN KEY(workspace_id,list_id,section_id) REFERENCES todo_v3.sections(workspace_id,list_id,id),
 FOREIGN KEY(workspace_id,parent_id) REFERENCES todo_v3.tasks(workspace_id,id),
 CHECK(parent_id IS DISTINCT FROM id),
 CHECK(updated_at>=created_at AND (completed_at IS NULL OR completed_at BETWEEN created_at AND updated_at) AND (deleted_at IS NULL OR deleted_at BETWEEN created_at AND updated_at)),
 CHECK((status='pending' AND completed_at IS NULL AND deleted_at IS NULL) OR (status='completed' AND completed_at IS NOT NULL AND deleted_at IS NULL) OR (status='deleted' AND deleted_at IS NOT NULL))
);
CREATE INDEX tasks_by_list ON todo_v3.tasks(workspace_id,list_id,sort_key,id);
CREATE INDEX tasks_by_parent ON todo_v3.tasks(workspace_id,parent_id);
CREATE TABLE todo_v3.task_tags(
 workspace_id uuid NOT NULL,task_id uuid NOT NULL,tag_id uuid NOT NULL,
 PRIMARY KEY(workspace_id,task_id,tag_id),
 FOREIGN KEY(workspace_id,task_id) REFERENCES todo_v3.tasks(workspace_id,id),
 FOREIGN KEY(workspace_id,tag_id) REFERENCES todo_v3.tags(workspace_id,id)
);
CREATE TABLE todo_v3.task_dependencies(
 workspace_id uuid NOT NULL,task_id uuid NOT NULL,dependency_id uuid NOT NULL CHECK(dependency_id<>task_id),
 PRIMARY KEY(workspace_id,task_id,dependency_id),
 FOREIGN KEY(workspace_id,task_id) REFERENCES todo_v3.tasks(workspace_id,id),
 FOREIGN KEY(workspace_id,dependency_id) REFERENCES todo_v3.tasks(workspace_id,id)
);
CREATE INDEX dependencies_by_target ON todo_v3.task_dependencies(workspace_id,dependency_id);
CREATE TABLE todo_v3.checklist_items(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('checklist'::text) STORED,task_id uuid NOT NULL,
 text text NOT NULL CHECK(char_length(text) BETWEEN 1 AND 1000 AND text ~ '[^[:space:]]'),done boolean NOT NULL DEFAULT false,
 sort_key text COLLATE "C" NOT NULL CHECK(sort_key ~ '^[0-9a-f]{16}$' AND sort_key NOT IN('0000000000000000','ffffffffffffffff')),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind),
 FOREIGN KEY(workspace_id,task_id) REFERENCES todo_v3.tasks(workspace_id,id)
);
CREATE INDEX checklist_by_task ON todo_v3.checklist_items(workspace_id,task_id,sort_key,id);
CREATE TABLE todo_v3.reminders(
 workspace_id uuid NOT NULL,id uuid NOT NULL,kind text GENERATED ALWAYS AS ('reminder'::text) STORED,task_id uuid NOT NULL,
 when_value jsonb NOT NULL,enabled boolean NOT NULL DEFAULT true,
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,id,kind) REFERENCES todo_v3.entity_ids(workspace_id,id,kind),
 FOREIGN KEY(workspace_id,task_id) REFERENCES todo_v3.tasks(workspace_id,id)
);
CREATE INDEX reminders_by_task ON todo_v3.reminders(workspace_id,task_id,id);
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
ALTER TABLE todo_v3.folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.task_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.task_dependencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.checklist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_v3.commits ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION todo_v3.exact(v jsonb,fields text[]) RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
 SELECT CASE WHEN jsonb_typeof(v)='object' THEN (SELECT count(*)=cardinality(fields) AND coalesce(bool_and(k=ANY(fields)),false) FROM jsonb_object_keys(v) k) ELSE false END
$$;
-- Civil, floating, absolute and explicitly resolved zoned values. PostgreSQL
-- validates the same wall time as the TS client, including a DST fold choice.
CREATE FUNCTION todo_v3.valid_temporal(v jsonb) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE k text; d text; wall text; z text; stamp text; u timestamptz;
BEGIN
 IF v='null'::jsonb THEN RETURN true;END IF;
 IF jsonb_typeof(v) IS DISTINCT FROM 'object' THEN RETURN false;END IF;
 k:=v->>'kind';
 IF k='date' THEN
  IF NOT todo_v3.exact(v,ARRAY['kind','date']) OR jsonb_typeof(v->'date') IS DISTINCT FROM 'string' THEN RETURN false;END IF;
  d:=v->>'date';
 ELSIF k IN('floating','zoned') THEN
  IF NOT todo_v3.exact(v,CASE WHEN k='floating' THEN ARRAY['kind','dateTime'] ELSE ARRAY['kind','dateTime','timeZone','timestamp'] END) OR jsonb_typeof(v->'dateTime') IS DISTINCT FROM 'string' THEN RETURN false;END IF;
  wall:=v->>'dateTime';
  IF wall !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]$' THEN RETURN false;END IF;
  d:=left(wall,10);
 ELSIF k='instant' THEN
  IF NOT todo_v3.exact(v,ARRAY['kind','timestamp']) THEN RETURN false;END IF;
 ELSE RETURN false;
 END IF;
 IF d IS NOT NULL AND (d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR left(d,4) NOT BETWEEN '1900' AND '9998' OR to_char(d::date,'YYYY-MM-DD')<>d) THEN RETURN false;END IF;
 IF k IN('date','floating') THEN RETURN true;END IF;
 IF jsonb_typeof(v->'timestamp') IS DISTINCT FROM 'string' THEN RETURN false;END IF;
 stamp:=v->>'timestamp';
 IF stamp !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9][.][0-9]{3}Z$' OR left(stamp,4) NOT BETWEEN '1900' AND '9998' THEN RETURN false;END IF;
 u:=stamp::timestamptz;
 IF to_char(u AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')<>stamp THEN RETURN false;END IF;
 IF k='instant' THEN RETURN true;END IF;
 z:=v->>'timeZone';
 IF jsonb_typeof(v->'timeZone') IS DISTINCT FROM 'string' OR char_length(z)>100 OR (z<>'UTC' AND z !~ '^[A-Za-z_]+(/[A-Za-z0-9_+\-]+)+$') OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=z) OR right(stamp,8)<>':00.000Z' THEN RETURN false;END IF;
 RETURN to_char(u AT TIME ZONE z,'YYYY-MM-DD"T"HH24:MI')=wall;
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow OR invalid_parameter_value THEN RETURN false;
END $$;
ALTER TABLE todo_v3.tasks ADD CHECK(coalesce(todo_v3.valid_temporal(start_value),false)), ADD CHECK(coalesce(todo_v3.valid_temporal(deadline_value),false));
ALTER TABLE todo_v3.reminders ADD CHECK(coalesce(todo_v3.valid_temporal(when_value),false) AND when_value->>'kind' IN('floating','instant','zoned') AND jsonb_typeof(when_value)='object');
CREATE FUNCTION todo_v3.iso(v timestamptz) RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
 SELECT to_char(v AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;
CREATE FUNCTION todo_v3.list_json(r todo_v3.lists) RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path='' AS $$
 SELECT jsonb_build_object('kind','list','id',r.id,'workspaceId',r.workspace_id,'revision',r.revision::text,'name',r.name,'folderId',r.folder_id)
$$;
CREATE FUNCTION todo_v3.catalog_json(w uuid,target uuid) RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path='' AS $$
 SELECT body FROM (
 SELECT id, jsonb_build_object('kind','folder','workspaceId',workspace_id,'id',id,'revision',revision::text,'name',name) body FROM todo_v3.folders WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','tag','workspaceId',workspace_id,'id',id,'revision',revision::text,'name',name) FROM todo_v3.tags WHERE workspace_id=w
 UNION ALL SELECT id,jsonb_build_object('kind','section','workspaceId',workspace_id,'id',id,'revision',revision::text,'name',name,'listId',list_id) FROM todo_v3.sections WHERE workspace_id=w
 UNION ALL SELECT id,todo_v3.list_json(l) FROM todo_v3.lists l WHERE workspace_id=w
 ) x WHERE id=target
$$;
CREATE FUNCTION todo_v3.checklist_json(r todo_v3.checklist_items) RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path='' AS $$
 SELECT jsonb_build_object('kind','checklist','workspaceId',r.workspace_id,'id',r.id,'revision',r.revision::text,'taskId',r.task_id,'text',r.text,'done',r.done,'sortKey',r.sort_key)
$$;
CREATE FUNCTION todo_v3.reminder_json(r todo_v3.reminders) RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path='' AS $$
 SELECT jsonb_build_object('kind','reminder','workspaceId',r.workspace_id,'id',r.id,'revision',r.revision::text,'taskId',r.task_id,'when',r.when_value,'enabled',r.enabled)
$$;
CREATE FUNCTION todo_v3.id_array(v jsonb) RETURNS uuid[] LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE item jsonb; a uuid[]:='{}'; x uuid;
BEGIN
 IF jsonb_typeof(v) IS DISTINCT FROM 'array' OR jsonb_array_length(v)>100 THEN RAISE EXCEPTION 'invalid entity links';END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(v) LOOP
  IF jsonb_typeof(item) IS DISTINCT FROM 'string' THEN RAISE EXCEPTION 'invalid link identity';END IF;
  x:=(item#>>'{}')::uuid;
  IF item#>>'{}' IS DISTINCT FROM x::text OR x=ANY(a) THEN RAISE EXCEPTION 'duplicate or invalid entity links';END IF;
  a:=array_append(a,x);
 END LOOP;
 RETURN ARRAY(SELECT unnest(a) ORDER BY 1);
END $$;
CREATE FUNCTION todo_v3.valid_rank(v jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT jsonb_typeof(v)='string' AND (v#>>'{}') ~ '^[0-9a-f]{16}$' AND (v#>>'{}') NOT IN('0000000000000000','ffffffffffffffff')
$$;
CREATE FUNCTION todo_v3.task_json(r todo_v3.tasks) RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path='' AS $$
 SELECT jsonb_build_object('kind','task','id',r.id,'workspaceId',r.workspace_id,'listId',r.list_id,'sectionId',r.section_id,'parentId',r.parent_id,'sortKey',r.sort_key,'start',r.start_value,'deadline',r.deadline_value,'durationMinutes',r.duration_minutes,
 'tagIds',coalesce((SELECT jsonb_agg(tag_id ORDER BY tag_id) FROM todo_v3.task_tags WHERE workspace_id=r.workspace_id AND task_id=r.id),'[]'::jsonb),
 'dependsOn',coalesce((SELECT jsonb_agg(dependency_id ORDER BY dependency_id) FROM todo_v3.task_dependencies WHERE workspace_id=r.workspace_id AND task_id=r.id),'[]'::jsonb),'revision',r.revision::text,'title',r.title,'notes',r.notes,'priority',r.priority,'status',r.status,'createdAt',todo_v3.iso(r.created_at),'updatedAt',todo_v3.iso(r.updated_at),'completedAt',todo_v3.iso(r.completed_at),'deletedAt',todo_v3.iso(r.deleted_at))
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
DECLARE w uuid;d uuid;o uuid;g bigint;h bigint;now_at timestamptz; c jsonb; typ text;target uuid; parent_list uuid; p jsonb; r todo_v3.tasks%ROWTYPE; l todo_v3.lists%ROWTYPE; prior todo_v3.receipts%ROWTYPE; status text:='accepted'; reason text; change jsonb; result jsonb; br bigint; entity_revision bigint; dep jsonb; dep_row todo_v3.receipts%ROWTYPE; catalog_kind text; catalog jsonb; ck todo_v3.checklist_items%ROWTYPE; rem todo_v3.reminders%ROWTYPE; sec uuid; par uuid; tag_ids uuid[]; dependency_ids uuid[]; folder uuid; batch_ids uuid[]; batch jsonb; member jsonb; member_id uuid; member_rev bigint;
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
  IF typ='task.completeBatch' THEN RAISE EXCEPTION 'batch requires confirmed inputs';END IF;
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
 ELSIF typ IN('folder.create','tag.create','section.create') THEN
  IF NOT coalesce(todo_v3.exact(c,CASE WHEN typ='section.create' THEN ARRAY['type','id','name','listId'] ELSE ARRAY['type','id','name'] END),false) OR jsonb_typeof(c->'name') IS DISTINCT FROM 'string' OR char_length(c->>'name') NOT BETWEEN 1 AND 200 OR c->>'name' !~ '[^[:space:]]' THEN RAISE EXCEPTION 'invalid catalog';END IF;
  IF typ='section.create' THEN
   parent_list:=(c->>'listId')::uuid;
   IF parent_list IS NULL OR c->>'listId' IS DISTINCT FROM parent_list::text THEN RAISE EXCEPTION 'invalid list identity';END IF;
  END IF;
  IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=target) THEN status:='conflict';reason:='identity-reserved';
  ELSIF typ='section.create' AND NOT EXISTS(SELECT 1 FROM todo_v3.lists WHERE workspace_id=w AND id=parent_list) THEN status:='rejected';reason:='list-not-found';
  ELSE
   catalog_kind:=split_part(typ,'.',1);INSERT INTO todo_v3.entity_ids VALUES(w,target,catalog_kind);
   IF catalog_kind='folder' THEN INSERT INTO todo_v3.folders(workspace_id,id,name) VALUES(w,target,c->>'name');
   ELSIF catalog_kind='tag' THEN INSERT INTO todo_v3.tags(workspace_id,id,name) VALUES(w,target,c->>'name');
   ELSE INSERT INTO todo_v3.sections(workspace_id,id,list_id,name) VALUES(w,target,parent_list,c->>'name');END IF;
   change:=todo_v3.catalog_json(w,target);entity_revision:=1;
  END IF;
 ELSIF typ IN('catalog.rename','list.organize') THEN
  IF jsonb_typeof(c->'baseRevision') IS DISTINCT FROM 'string' OR c->>'baseRevision' !~ '^[1-9][0-9]{0,18}$' THEN RAISE EXCEPTION 'invalid base revision';END IF;
  br:=(c->>'baseRevision')::bigint;
  IF typ='catalog.rename' THEN
   IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','name']) OR jsonb_typeof(c->'name') IS DISTINCT FROM 'string' OR char_length(c->>'name') NOT BETWEEN 1 AND 200 OR c->>'name' !~ '[^[:space:]]' THEN RAISE EXCEPTION 'invalid catalog rename';END IF;
  ELSE
   IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','folderId']) THEN RAISE EXCEPTION 'invalid list organization';END IF;
   folder:=(c->>'folderId')::uuid;
   IF folder IS NOT NULL AND c->>'folderId' IS DISTINCT FROM folder::text THEN RAISE EXCEPTION 'invalid folder identity';END IF;
  END IF;
  catalog:=todo_v3.catalog_json(w,target);
  IF catalog IS NULL THEN status:='rejected';reason:='entity-not-found';
  ELSIF (catalog->>'revision')::bigint<>br THEN status:='conflict';reason:='revision-conflict';
  ELSIF typ='list.organize' AND catalog->>'kind'<>'list' THEN status:='rejected';reason:='list-not-found';
  ELSIF typ='list.organize' AND folder IS NOT NULL AND NOT EXISTS(SELECT 1 FROM todo_v3.folders WHERE workspace_id=w AND id=folder) THEN status:='rejected';reason:='folder-not-found';
  ELSE
   entity_revision:=br;
   IF typ='catalog.rename' AND catalog->>'name' IS DISTINCT FROM c->>'name' THEN
    CASE catalog->>'kind'
    WHEN 'folder' THEN UPDATE todo_v3.folders SET name=c->>'name',revision=revision+1 WHERE workspace_id=w AND id=target;
    WHEN 'tag' THEN UPDATE todo_v3.tags SET name=c->>'name',revision=revision+1 WHERE workspace_id=w AND id=target;
    WHEN 'section' THEN UPDATE todo_v3.sections SET name=c->>'name',revision=revision+1 WHERE workspace_id=w AND id=target;
    WHEN 'list' THEN UPDATE todo_v3.lists SET name=c->>'name',revision=revision+1 WHERE workspace_id=w AND id=target;
    END CASE;
    change:=todo_v3.catalog_json(w,target);entity_revision:=br+1;
   ELSIF typ='list.organize' AND catalog->'folderId' IS DISTINCT FROM c->'folderId' THEN
    UPDATE todo_v3.lists SET folder_id=folder,revision=revision+1 WHERE workspace_id=w AND id=target;
    change:=todo_v3.catalog_json(w,target);entity_revision:=br+1;
   END IF;
  END IF;
 ELSIF typ IN('checklist.create','checklist.edit') THEN
  IF NOT todo_v3.exact(c,CASE WHEN typ='checklist.create' THEN ARRAY['type','id','taskId','text','sortKey'] ELSE ARRAY['type','id','baseRevision','text','done','sortKey'] END) OR jsonb_typeof(c->'text') IS DISTINCT FROM 'string' OR char_length(c->>'text') NOT BETWEEN 1 AND 1000 OR c->>'text' !~ '[^[:space:]]' OR NOT coalesce(todo_v3.valid_rank(c->'sortKey'),false) THEN RAISE EXCEPTION 'invalid checklist';END IF;
  IF typ='checklist.create' THEN
   par:=(c->>'taskId')::uuid;
   IF par IS NULL OR c->>'taskId' IS DISTINCT FROM par::text THEN RAISE EXCEPTION 'invalid task identity';END IF;
   IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=target) THEN status:='conflict';reason:='identity-reserved';
   ELSIF NOT EXISTS(SELECT 1 FROM todo_v3.tasks WHERE workspace_id=w AND id=par AND todo_v3.tasks.status<>'deleted') THEN status:='rejected';reason:='task-not-active';
   ELSE INSERT INTO todo_v3.entity_ids VALUES(w,target,'checklist'); INSERT INTO todo_v3.checklist_items(workspace_id,id,task_id,text,sort_key) VALUES(w,target,par,c->>'text',c->>'sortKey') RETURNING * INTO ck;change:=todo_v3.checklist_json(ck);entity_revision:=ck.revision;END IF;
  ELSE
   IF jsonb_typeof(c->'done') IS DISTINCT FROM 'boolean' OR jsonb_typeof(c->'baseRevision') IS DISTINCT FROM 'string' OR c->>'baseRevision' !~ '^[1-9][0-9]{0,18}$' THEN RAISE EXCEPTION 'invalid checklist edit';END IF;
   br:=(c->>'baseRevision')::bigint;
   SELECT * INTO ck FROM todo_v3.checklist_items WHERE workspace_id=w AND id=target;
   IF NOT FOUND THEN status:='rejected';reason:='checklist-not-found';
   ELSIF ck.revision<>br THEN status:='conflict';reason:='revision-conflict';
   ELSIF NOT EXISTS(SELECT 1 FROM todo_v3.tasks WHERE workspace_id=w AND id=ck.task_id AND todo_v3.tasks.status<>'deleted') THEN status:='rejected';reason:='task-not-active';
   ELSE
    IF (ck.text,ck.done,ck.sort_key) IS DISTINCT FROM (c->>'text',(c->>'done')::boolean,c->>'sortKey') THEN
     UPDATE todo_v3.checklist_items SET text=c->>'text',done=(c->>'done')::boolean,sort_key=c->>'sortKey',revision=revision+1 WHERE workspace_id=w AND id=target RETURNING * INTO ck;change:=todo_v3.checklist_json(ck);
    END IF;
    entity_revision:=ck.revision;
   END IF;
  END IF;
 ELSIF typ IN('reminder.create','reminder.edit') THEN
  IF NOT todo_v3.exact(c,CASE WHEN typ='reminder.create' THEN ARRAY['type','id','taskId','when'] ELSE ARRAY['type','id','baseRevision','when','enabled'] END) OR NOT coalesce(todo_v3.valid_temporal(c->'when'),false) OR jsonb_typeof(c->'when') IS DISTINCT FROM 'object' OR (c->'when'->>'kind') NOT IN('floating','instant','zoned') THEN RAISE EXCEPTION 'invalid reminder';END IF;
  IF typ='reminder.create' THEN
   par:=(c->>'taskId')::uuid;
   IF par IS NULL OR c->>'taskId' IS DISTINCT FROM par::text THEN RAISE EXCEPTION 'invalid task identity';END IF;
   IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=target) THEN status:='conflict';reason:='identity-reserved';
   ELSIF NOT EXISTS(SELECT 1 FROM todo_v3.tasks t WHERE t.workspace_id=w AND t.id=par AND t.status<>'deleted') THEN status:='rejected';reason:='task-not-active';
   ELSE INSERT INTO todo_v3.entity_ids VALUES(w,target,'reminder');INSERT INTO todo_v3.reminders(workspace_id,id,task_id,when_value) VALUES(w,target,par,c->'when') RETURNING * INTO rem;change:=todo_v3.reminder_json(rem);entity_revision:=rem.revision;END IF;
  ELSE
   IF jsonb_typeof(c->'enabled') IS DISTINCT FROM 'boolean' OR jsonb_typeof(c->'baseRevision') IS DISTINCT FROM 'string' OR c->>'baseRevision' !~ '^[1-9][0-9]{0,18}$' THEN RAISE EXCEPTION 'invalid reminder edit';END IF;
   br:=(c->>'baseRevision')::bigint;
   SELECT * INTO rem FROM todo_v3.reminders WHERE workspace_id=w AND id=target;
   IF NOT FOUND THEN status:='rejected';reason:='reminder-not-found';
   ELSIF rem.revision<>br THEN status:='conflict';reason:='revision-conflict';
   ELSIF NOT EXISTS(SELECT 1 FROM todo_v3.tasks t WHERE t.workspace_id=w AND t.id=rem.task_id AND t.status<>'deleted') THEN status:='rejected';reason:='task-not-active';
   ELSE
    IF (rem.when_value,rem.enabled) IS DISTINCT FROM (c->'when',(c->>'enabled')::boolean) THEN
     UPDATE todo_v3.reminders SET when_value=c->'when',enabled=(c->>'enabled')::boolean,revision=revision+1 WHERE workspace_id=w AND id=target RETURNING * INTO rem;change:=todo_v3.reminder_json(rem);
    END IF;
    entity_revision:=rem.revision;
   END IF;
  END IF;
 ELSIF typ='task.completeBatch' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','others']) OR jsonb_typeof(c->'others') IS DISTINCT FROM 'array' OR jsonb_array_length(c->'others') NOT BETWEEN 1 AND 99 THEN RAISE EXCEPTION 'invalid batch';END IF;
  batch:=jsonb_build_array(jsonb_build_object('id',target,'baseRevision',c->'baseRevision'))||(c->'others');
  batch_ids:='{}';
  FOR member IN SELECT value FROM jsonb_array_elements(batch) LOOP
   IF NOT todo_v3.exact(member,ARRAY['id','baseRevision']) OR jsonb_typeof(member->'baseRevision') IS DISTINCT FROM 'string' OR member->>'baseRevision' !~ '^[1-9][0-9]{0,18}$' THEN RAISE EXCEPTION 'invalid batch member';END IF;
   member_id:=(member->>'id')::uuid;member_rev:=(member->>'baseRevision')::bigint;
   IF member_id IS NULL OR member->>'id' IS DISTINCT FROM member_id::text OR member_id=ANY(batch_ids) THEN RAISE EXCEPTION 'invalid or duplicate batch identity';END IF;
   batch_ids:=array_append(batch_ids,member_id);
   SELECT * INTO r FROM todo_v3.tasks WHERE workspace_id=w AND id=member_id;
   IF NOT FOUND THEN status:='rejected';reason:='task-not-found';
   ELSIF r.revision<>member_rev THEN status:='conflict';reason:='revision-conflict';
   ELSIF r.status<>'pending' THEN status:='conflict';reason:='lifecycle-conflict';END IF;
  END LOOP;
  IF reason IS NULL AND EXISTS(SELECT 1 FROM todo_v3.task_dependencies d JOIN todo_v3.tasks t ON t.workspace_id=d.workspace_id AND t.id=d.dependency_id WHERE d.workspace_id=w AND d.task_id=ANY(batch_ids) AND t.status<>'completed' AND NOT(t.id=ANY(batch_ids) AND t.status='pending')) THEN status:='rejected';reason:='dependency-blocked';END IF;
  IF reason IS NULL THEN
   UPDATE todo_v3.tasks SET status='completed',completed_at=greatest(now_at,updated_at),updated_at=greatest(now_at,updated_at),revision=revision+1,lifecycle_rev=revision+1 WHERE workspace_id=w AND id=ANY(batch_ids);
   SELECT jsonb_agg(todo_v3.task_json(t) ORDER BY id) INTO change FROM todo_v3.tasks t WHERE workspace_id=w AND id=ANY(batch_ids);
   SELECT revision INTO entity_revision FROM todo_v3.tasks WHERE workspace_id=w AND id=target;
  END IF;
 ELSIF typ='task.create' THEN
  IF NOT todo_v3.exact(c,ARRAY['type','id','listId','title','notes','priority']) OR jsonb_typeof(c->'title') IS DISTINCT FROM 'string' OR char_length(c->>'title') NOT BETWEEN 1 AND 1000 OR c->>'title' !~ '[^[:space:]]' OR jsonb_typeof(c->'notes') IS DISTINCT FROM 'string' OR char_length(c->>'notes')>100000 OR jsonb_typeof(c->'priority') IS DISTINCT FROM 'number' OR c->>'priority' NOT IN('0','1','2','3') THEN RAISE EXCEPTION 'invalid task'; END IF;
  parent_list:=(c->>'listId')::uuid;
  IF parent_list IS NULL OR c->>'listId' IS DISTINCT FROM parent_list::text THEN RAISE EXCEPTION 'invalid list identity'; END IF;
  IF EXISTS(SELECT 1 FROM todo_v3.entity_ids WHERE workspace_id=w AND id=target) THEN status:='conflict';reason:='identity-reserved';
  ELSIF NOT EXISTS(SELECT 1 FROM todo_v3.lists WHERE workspace_id=w AND id=parent_list) THEN status:='rejected';reason:='list-not-found';
  ELSE INSERT INTO todo_v3.entity_ids VALUES(w,target,'task'); INSERT INTO todo_v3.tasks(workspace_id,id,list_id,title,notes,priority,status,created_at,updated_at) VALUES(w,target,parent_list,c->>'title',c->>'notes',(c->>'priority')::smallint,'pending',now_at,now_at) RETURNING * INTO r;change:=todo_v3.task_json(r);END IF;
 ELSIF typ IN('task.edit','task.complete','task.delete','task.restore','task.reopen','task.organize','task.schedule') THEN
  IF jsonb_typeof(c->'baseRevision') IS DISTINCT FROM 'string' OR c->>'baseRevision' !~ '^[1-9][0-9]{0,18}$' THEN RAISE EXCEPTION 'invalid base revision'; END IF;
  br:=(c->>'baseRevision')::bigint;
  IF typ='task.edit' THEN
   p:=c->'patch';
   IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','patch']) OR jsonb_typeof(p) IS DISTINCT FROM 'object' OR p='{}'::jsonb OR EXISTS(SELECT 1 FROM jsonb_object_keys(p) k WHERE k NOT IN('title','notes','priority')) OR (p?'title' AND (jsonb_typeof(p->'title') IS DISTINCT FROM 'string' OR char_length(p->>'title') NOT BETWEEN 1 AND 1000 OR p->>'title' !~ '[^[:space:]]')) OR (p?'notes' AND (jsonb_typeof(p->'notes') IS DISTINCT FROM 'string' OR char_length(p->>'notes')>100000)) OR (p?'priority' AND (jsonb_typeof(p->'priority') IS DISTINCT FROM 'number' OR p->>'priority' NOT IN('0','1','2','3'))) THEN RAISE EXCEPTION 'invalid edit'; END IF;
  ELSIF typ='task.schedule' THEN
   IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','start','deadline','durationMinutes']) OR NOT coalesce(todo_v3.valid_temporal(c->'start'),false) OR NOT coalesce(todo_v3.valid_temporal(c->'deadline'),false) OR jsonb_typeof(c->'durationMinutes') IS DISTINCT FROM 'number' OR c->>'durationMinutes' !~ '^[1-9][0-9]{0,4}$' OR (c->>'durationMinutes')::integer NOT BETWEEN 1 AND 10080 THEN RAISE EXCEPTION 'invalid schedule';END IF;
  ELSIF typ='task.organize' THEN
   IF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision','listId','sectionId','parentId','tagIds','dependsOn','sortKey']) OR NOT coalesce(todo_v3.valid_rank(c->'sortKey'),false) THEN RAISE EXCEPTION 'invalid task organization';END IF;
   parent_list:=(c->>'listId')::uuid;sec:=(c->>'sectionId')::uuid;par:=(c->>'parentId')::uuid;
   IF parent_list IS NULL OR c->>'listId' IS DISTINCT FROM parent_list::text OR (sec IS NOT NULL AND c->>'sectionId' IS DISTINCT FROM sec::text) OR (par IS NOT NULL AND c->>'parentId' IS DISTINCT FROM par::text) THEN RAISE EXCEPTION 'invalid organization identity';END IF;
   tag_ids:=todo_v3.id_array(c->'tagIds');dependency_ids:=todo_v3.id_array(c->'dependsOn');
  ELSIF NOT todo_v3.exact(c,ARRAY['type','id','baseRevision']) THEN RAISE EXCEPTION 'invalid lifecycle'; END IF;
  SELECT * INTO r FROM todo_v3.tasks WHERE workspace_id=w AND id=target;
  IF NOT FOUND THEN status:='rejected';reason:='task-not-found';
  ELSIF br>r.revision OR (r.revision<>br AND typ<>'task.edit') THEN status:='conflict';reason:='revision-conflict';
  ELSIF typ='task.edit' AND r.revision>br AND r.lifecycle_rev>br THEN status:='conflict';reason:='lifecycle-conflict';
  ELSIF typ='task.edit' AND r.revision>br AND ((p?'title' AND r.title_rev>br) OR (p?'notes' AND r.notes_rev>br) OR (p?'priority' AND r.priority_rev>br)) THEN status:='conflict';reason:='field-conflict';
  ELSIF (typ IN('task.edit','task.organize','task.schedule') AND r.status='deleted') OR (typ='task.complete' AND r.status='deleted') OR (typ='task.restore' AND r.status<>'deleted') OR (typ='task.reopen' AND r.status='deleted') THEN status:='conflict';reason:='lifecycle-conflict';
  ELSE
   now_at:=greatest(now_at,r.updated_at);
   IF typ='task.edit' THEN
    IF (coalesce(p->>'title',r.title),coalesce(p->>'notes',r.notes),coalesce((p->>'priority')::smallint,r.priority)) IS DISTINCT FROM (r.title,r.notes,r.priority) THEN
     UPDATE todo_v3.tasks SET title_rev=CASE WHEN p?'title' AND p->>'title' IS DISTINCT FROM r.title THEN revision+1 ELSE title_rev END,notes_rev=CASE WHEN p?'notes' AND p->>'notes' IS DISTINCT FROM r.notes THEN revision+1 ELSE notes_rev END,priority_rev=CASE WHEN p?'priority' AND (p->>'priority')::smallint IS DISTINCT FROM r.priority THEN revision+1 ELSE priority_rev END,title=coalesce(p->>'title',r.title),notes=coalesce(p->>'notes',r.notes),priority=coalesce((p->>'priority')::smallint,r.priority),revision=revision+1,updated_at=now_at WHERE workspace_id=w AND id=target RETURNING * INTO r;change:=todo_v3.task_json(r);
    END IF;
   ELSIF typ='task.schedule' THEN
    IF (r.start_value,r.deadline_value,r.duration_minutes) IS DISTINCT FROM (c->'start',c->'deadline',(c->>'durationMinutes')::integer) THEN
     UPDATE todo_v3.tasks SET start_value=c->'start',deadline_value=c->'deadline',duration_minutes=(c->>'durationMinutes')::integer,revision=revision+1,updated_at=now_at WHERE workspace_id=w AND id=target RETURNING * INTO r;change:=todo_v3.task_json(r);
    END IF;
   ELSIF typ='task.organize' THEN
    IF NOT EXISTS(SELECT 1 FROM todo_v3.lists WHERE workspace_id=w AND id=parent_list) THEN status:='rejected';reason:='list-not-found';
    ELSIF sec IS NOT NULL AND NOT EXISTS(SELECT 1 FROM todo_v3.sections WHERE workspace_id=w AND id=sec AND list_id=parent_list) THEN status:='rejected';reason:='section-not-found';
    ELSIF EXISTS(SELECT 1 FROM unnest(tag_ids) x WHERE NOT EXISTS(SELECT 1 FROM todo_v3.tags WHERE workspace_id=w AND id=x)) THEN status:='rejected';reason:='tag-not-found';
    ELSIF EXISTS(SELECT 1 FROM unnest(dependency_ids||CASE WHEN par IS NULL THEN '{}'::uuid[] ELSE ARRAY[par] END) x WHERE NOT EXISTS(SELECT 1 FROM todo_v3.tasks t WHERE t.workspace_id=w AND t.id=x AND t.status<>'deleted')) THEN status:='rejected';reason:='task-link-not-active';
    ELSIF EXISTS(WITH RECURSIVE reachable(id) AS (
      SELECT unnest(dependency_ids||CASE WHEN par IS NULL THEN '{}'::uuid[] ELSE ARRAY[par] END)
      UNION SELECT x.id FROM reachable z CROSS JOIN LATERAL(
       SELECT t.parent_id id FROM todo_v3.tasks t WHERE t.workspace_id=w AND t.id=z.id AND t.parent_id IS NOT NULL
       UNION SELECT d.dependency_id FROM todo_v3.task_dependencies d WHERE d.workspace_id=w AND d.task_id=z.id
      ) x
     ) SELECT 1 FROM reachable WHERE id=target) THEN status:='rejected';reason:='relationship-cycle';
    ELSE
     IF (r.list_id,r.section_id,r.parent_id,r.sort_key) IS DISTINCT FROM (parent_list,sec,par,c->>'sortKey') OR tag_ids IS DISTINCT FROM ARRAY(SELECT tag_id FROM todo_v3.task_tags WHERE workspace_id=w AND task_id=target ORDER BY tag_id) OR dependency_ids IS DISTINCT FROM ARRAY(SELECT dependency_id FROM todo_v3.task_dependencies WHERE workspace_id=w AND task_id=target ORDER BY dependency_id) THEN
      UPDATE todo_v3.tasks SET list_id=parent_list,section_id=sec,parent_id=par,sort_key=c->>'sortKey',revision=revision+1,updated_at=now_at WHERE workspace_id=w AND id=target RETURNING * INTO r;
      DELETE FROM todo_v3.task_tags WHERE workspace_id=w AND task_id=target AND NOT(tag_id=ANY(tag_ids)); INSERT INTO todo_v3.task_tags SELECT w,target,unnest(tag_ids) ON CONFLICT DO NOTHING;
      DELETE FROM todo_v3.task_dependencies WHERE workspace_id=w AND task_id=target AND NOT(dependency_id=ANY(dependency_ids)); INSERT INTO todo_v3.task_dependencies SELECT w,target,unnest(dependency_ids) ON CONFLICT DO NOTHING;
      change:=todo_v3.task_json(r);
     END IF;
    END IF;
   ELSIF typ='task.complete' AND r.status='pending' THEN
    IF EXISTS(SELECT 1 FROM todo_v3.task_dependencies d JOIN todo_v3.tasks t ON t.workspace_id=d.workspace_id AND t.id=d.dependency_id WHERE d.workspace_id=w AND d.task_id=target AND t.status<>'completed') THEN status:='rejected';reason:='dependency-blocked';
    ELSE UPDATE todo_v3.tasks SET status='completed',completed_at=now_at,lifecycle_rev=revision+1,revision=revision+1,updated_at=now_at WHERE workspace_id=w AND id=target RETURNING * INTO r;change:=todo_v3.task_json(r);END IF;
   ELSIF typ='task.reopen' AND r.status='completed' THEN
    UPDATE todo_v3.tasks SET status='pending',completed_at=NULL,lifecycle_rev=revision+1,revision=revision+1,updated_at=now_at WHERE workspace_id=w AND id=target RETURNING * INTO r;change:=todo_v3.task_json(r);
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
  INSERT INTO todo_v3.commits VALUES(w,h,CASE WHEN jsonb_typeof(change)='array' THEN change ELSE jsonb_build_array(change) END);
 END IF;
 IF status='accepted' THEN
  IF entity_revision IS NULL THEN IF typ='list.create' THEN entity_revision:=l.revision;ELSE entity_revision:=r.revision;END IF;END IF;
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
 UNION ALL SELECT id,todo_v3.task_json(t) FROM todo_v3.tasks t WHERE workspace_id=w
 UNION ALL SELECT id,todo_v3.catalog_json(w,id) FROM todo_v3.entity_ids WHERE workspace_id=w AND kind IN('folder','tag','section')
 UNION ALL SELECT id,todo_v3.checklist_json(ck) FROM todo_v3.checklist_items ck WHERE workspace_id=w
 UNION ALL SELECT id,todo_v3.reminder_json(rem) FROM todo_v3.reminders rem WHERE workspace_id=w) q;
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
