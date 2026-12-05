#!/bin/sh
# Only use a private, disposable local cluster. No URL or existing server accepted.
set -eu
for bin in initdb pg_ctl psql; do command -v "$bin" >/dev/null; done
base=$(mktemp -d /tmp/todo-v3-pg-fixture.XXXXXXXX)
chmod 700 "$base"
cleanup() { if pg_ctl -D "$base/db" status >/dev/null 2>&1; then pg_ctl -D "$base/db" -m immediate -w stop >/dev/null 2>&1 || { echo "Fixture cleanup needs attention: $base" >&2; return 1; }; fi; rm -rf -- "$base"; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir -m 700 "$base/socket"
initdb -D "$base/db" --no-locale --encoding=UTF8 --auth-local=trust --auth-host=reject >/dev/null
pg_ctl -D "$base/db" -l "$base/server.log" -o "-c listen_addresses='' -c unix_socket_directories=$base/socket -p 55439" -w start >/dev/null
psql -X -v ON_ERROR_STOP=1 -h "$base/socket" -p 55439 -U "$(id -un)" -d postgres -f "$(dirname "$0")/../../supabase/schema/v3/core.sql"

export PGHOST="$base/socket" PGPORT=55439 PGDATABASE=postgres PGUSER="$(id -un)"
psql -X -v ON_ERROR_STOP=1 -c "CREATE ROLE todo_v3_backend NOLOGIN NOBYPASSRLS; CREATE ROLE v3_untrusted NOLOGIN NOBYPASSRLS; CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN NOBYPASSRLS;"
psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/backend-role.sql"
psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/edge-gateway.sql"
# Verify restrictive policy against an intentionally broad synthetic prior
# storage policy; this is NOT the actual Supabase Storage schema/service.
psql -X -v ON_ERROR_STOP=1 -c "CREATE SCHEMA storage; CREATE TABLE storage.objects(bucket_id text NOT NULL,name text NOT NULL); ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY; GRANT USAGE ON SCHEMA storage TO anon,authenticated; GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO anon,authenticated; CREATE POLICY synthetic_broad ON storage.objects FOR ALL TO anon,authenticated USING(true) WITH CHECK(true); INSERT INTO storage.objects VALUES('todo-v3-attachments','private'),('other','ordinary');"
psql -X -v ON_ERROR_STOP=1 -f "$(dirname "$0")/../../supabase/schema/v3/attachment-storage-policy.sql"
node --import=tsx --test "$(dirname "$0")/pg-integration.test.mjs"
