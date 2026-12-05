-- Run as schema owner, after explicitly provisioning NOLOGIN role todo_v3_backend.
-- The verified-auth server uses a dedicated login granted this role, never a browser.
BEGIN;
GRANT USAGE ON SCHEMA todo_v3 TO todo_v3_backend;
GRANT SELECT,INSERT,UPDATE ON todo_v3.workspaces TO todo_v3_backend;
GRANT SELECT,INSERT ON todo_v3.members,todo_v3.devices TO todo_v3_backend;
GRANT UPDATE(ack_cursor,revoked) ON todo_v3.devices TO todo_v3_backend;
GRANT SELECT,INSERT ON todo_v3.entity_ids,todo_v3.lists,todo_v3.receipts,todo_v3.commits TO todo_v3_backend;
GRANT SELECT,INSERT,UPDATE ON todo_v3.tasks TO todo_v3_backend;
CREATE POLICY backend_workspaces ON todo_v3.workspaces TO todo_v3_backend USING(true) WITH CHECK(true);
CREATE POLICY backend_members ON todo_v3.members TO todo_v3_backend USING(true) WITH CHECK(true);
CREATE POLICY backend_devices ON todo_v3.devices TO todo_v3_backend USING(true) WITH CHECK(true);
CREATE POLICY backend_ids ON todo_v3.entity_ids TO todo_v3_backend USING(true) WITH CHECK(true);
CREATE POLICY backend_lists ON todo_v3.lists TO todo_v3_backend USING(true) WITH CHECK(true);
CREATE POLICY backend_tasks ON todo_v3.tasks TO todo_v3_backend USING(true) WITH CHECK(true);
CREATE POLICY backend_receipts ON todo_v3.receipts TO todo_v3_backend USING(true) WITH CHECK(true);
CREATE POLICY backend_commits ON todo_v3.commits TO todo_v3_backend USING(true) WITH CHECK(true);
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA todo_v3 TO todo_v3_backend;
REVOKE EXECUTE ON FUNCTION todo_v3.compact(uuid,bigint) FROM todo_v3_backend;
COMMIT;
