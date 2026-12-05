-- Isolated PostgreSQL 16 persistence contract. Not a Supabase migration.
CREATE ROLE fixture_reader_a NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE fixture_reader_b NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE fixture_writer NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE SCHEMA todo_fixture;
REVOKE ALL ON SCHEMA todo_fixture FROM PUBLIC;
GRANT USAGE ON SCHEMA todo_fixture TO fixture_reader_a,fixture_reader_b,fixture_writer;
CREATE TABLE todo_fixture.spaces (
 id uuid PRIMARY KEY, head bigint NOT NULL DEFAULT 0 CHECK(head>=0)
);
CREATE TABLE todo_fixture.members (
 role_name name NOT NULL, space uuid NOT NULL REFERENCES todo_fixture.spaces(id), PRIMARY KEY(role_name,space)
);
CREATE TABLE todo_fixture.records (
 space uuid NOT NULL REFERENCES todo_fixture.spaces(id), kind text NOT NULL, id text NOT NULL CHECK(length(id)>0),
 revision bigint NOT NULL CHECK(revision>0), body jsonb NOT NULL CHECK(jsonb_typeof(body)='object' AND jsonb_typeof(body->'id') IS NOT DISTINCT FROM 'string' AND body->>'id'=id),
 PRIMARY KEY(space,kind,id)
);
CREATE TABLE todo_fixture.operations (
 space uuid NOT NULL REFERENCES todo_fixture.spaces(id), id uuid NOT NULL, request_digest text NOT NULL CHECK(length(request_digest)=64),
 receipt jsonb NOT NULL, PRIMARY KEY(space,id)
);
CREATE TABLE todo_fixture.frames (
 space uuid NOT NULL REFERENCES todo_fixture.spaces(id), cursor bigint NOT NULL CHECK(cursor>0), body jsonb NOT NULL,
 PRIMARY KEY(space,cursor)
);
ALTER TABLE todo_fixture.spaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_fixture.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_fixture.records ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_fixture.operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE todo_fixture.frames ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_membership ON todo_fixture.members FOR SELECT TO fixture_reader_a,fixture_reader_b USING(role_name=current_user);
CREATE POLICY own_space ON todo_fixture.spaces FOR SELECT TO fixture_reader_a,fixture_reader_b USING(EXISTS(SELECT 1 FROM todo_fixture.members m WHERE m.space=id AND m.role_name=current_user));
CREATE POLICY own_records ON todo_fixture.records FOR SELECT TO fixture_reader_a,fixture_reader_b USING(EXISTS(SELECT 1 FROM todo_fixture.members m WHERE m.space=records.space AND m.role_name=current_user));
CREATE POLICY own_frames ON todo_fixture.frames FOR SELECT TO fixture_reader_a,fixture_reader_b USING(EXISTS(SELECT 1 FROM todo_fixture.members m WHERE m.space=frames.space AND m.role_name=current_user));
CREATE POLICY writer_spaces ON todo_fixture.spaces FOR ALL TO fixture_writer USING(true) WITH CHECK(true);
CREATE POLICY writer_records ON todo_fixture.records FOR ALL TO fixture_writer USING(true) WITH CHECK(true);
CREATE POLICY writer_operations ON todo_fixture.operations FOR ALL TO fixture_writer USING(true) WITH CHECK(true);
CREATE POLICY writer_frames ON todo_fixture.frames FOR ALL TO fixture_writer USING(true) WITH CHECK(true);
GRANT SELECT ON todo_fixture.members,todo_fixture.spaces,todo_fixture.records,todo_fixture.frames TO fixture_reader_a,fixture_reader_b;
GRANT SELECT,INSERT,UPDATE ON todo_fixture.spaces,todo_fixture.records,todo_fixture.operations,todo_fixture.frames TO fixture_writer;
-- Writer is a trusted backend role; users cannot impersonate it. Production
-- auth/JWT, device checks, domain execution and write endpoint are not modeled.
INSERT INTO todo_fixture.spaces VALUES ('10000000-0000-4000-8000-000000000001',0),('10000000-0000-4000-8000-000000000002',0);
INSERT INTO todo_fixture.members VALUES ('fixture_reader_a','10000000-0000-4000-8000-000000000001'),('fixture_reader_b','10000000-0000-4000-8000-000000000002');
INSERT INTO todo_fixture.records VALUES ('10000000-0000-4000-8000-000000000001','task','same',1,'{"id":"same","title":"A"}'),('10000000-0000-4000-8000-000000000002','task','same',1,'{"id":"same","title":"B"}');
SET ROLE fixture_reader_a;
DO $$ BEGIN
 IF (SELECT count(*) FROM todo_fixture.records)<>1 OR (SELECT body->>'title' FROM todo_fixture.records)<>'A' OR (SELECT count(*) FROM todo_fixture.spaces)<>1 THEN RAISE EXCEPTION 'RLS isolation failed'; END IF;
 BEGIN UPDATE todo_fixture.records SET body='{}'; RAISE EXCEPTION 'Reader write unexpectedly allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM 1 FROM todo_fixture.operations; RAISE EXCEPTION 'Private receipts visible'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE fixture_writer;
BEGIN;
SELECT head FROM todo_fixture.spaces WHERE id='10000000-0000-4000-8000-000000000001' FOR UPDATE;
UPDATE todo_fixture.records SET revision=2,body='{"id":"same","title":"updated"}' WHERE space='10000000-0000-4000-8000-000000000001' AND kind='task' AND id='same' AND revision=1;
INSERT INTO todo_fixture.operations VALUES ('10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',repeat('a',64),'{"cursor":"1"}');
INSERT INTO todo_fixture.frames VALUES ('10000000-0000-4000-8000-000000000001',1,'{"changes":[{"id":"same"}]}');
UPDATE todo_fixture.spaces SET head=1 WHERE id='10000000-0000-4000-8000-000000000001' AND head=0;
ROLLBACK;
DO $$ BEGIN
 IF (SELECT revision FROM todo_fixture.records WHERE space='10000000-0000-4000-8000-000000000001')<>1 OR (SELECT count(*) FROM todo_fixture.operations)<>0 OR (SELECT count(*) FROM todo_fixture.frames)<>0 THEN RAISE EXCEPTION 'Atomic rollback failed'; END IF;
END $$;
BEGIN;
SELECT head FROM todo_fixture.spaces WHERE id='10000000-0000-4000-8000-000000000001' FOR UPDATE;
UPDATE todo_fixture.records SET revision=2,body='{"id":"same","title":"updated"}' WHERE space='10000000-0000-4000-8000-000000000001' AND kind='task' AND id='same' AND revision=1;
INSERT INTO todo_fixture.operations VALUES ('10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',repeat('a',64),'{"cursor":"1"}');
INSERT INTO todo_fixture.frames VALUES ('10000000-0000-4000-8000-000000000001',1,'{"changes":[{"id":"same"}]}');
UPDATE todo_fixture.spaces SET head=1 WHERE id='10000000-0000-4000-8000-000000000001' AND head=0;
COMMIT;
DO $$ DECLARE n integer; BEGIN
 UPDATE todo_fixture.records SET revision=3 WHERE space='10000000-0000-4000-8000-000000000001' AND id='same' AND revision=1;
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>0 THEN RAISE EXCEPTION 'Stale CAS accepted'; END IF;
 BEGIN INSERT INTO todo_fixture.operations VALUES ('10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',repeat('b',64),'{}'); RAISE EXCEPTION 'Duplicate identity accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN INSERT INTO todo_fixture.records VALUES ('10000000-0000-4000-8000-000000000001','task','wrong',1,'{"id":"other"}'); RAISE EXCEPTION 'Invalid record accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN INSERT INTO todo_fixture.records VALUES ('10000000-0000-4000-8000-000000000001','task','missing-id',1,'{}'); RAISE EXCEPTION 'Missing identity accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE fixture_reader_b;
DO $$ BEGIN
 IF (SELECT count(*) FROM todo_fixture.records)<>1 OR (SELECT body->>'title' FROM todo_fixture.records)<>'B' OR (SELECT count(*) FROM todo_fixture.frames)<>0 THEN RAISE EXCEPTION 'Cross-space leakage'; END IF;
END $$;
RESET ROLE;
SET ROLE fixture_reader_a;
DO $$ BEGIN
 IF (SELECT revision FROM todo_fixture.records)<>2 OR (SELECT head FROM todo_fixture.spaces)<>1 OR (SELECT count(*) FROM todo_fixture.frames)<>1 THEN RAISE EXCEPTION 'Committed state missing'; END IF;
END $$;
RESET ROLE;
SELECT 'POSTGRES_CONTRACT_OK' AS result;
