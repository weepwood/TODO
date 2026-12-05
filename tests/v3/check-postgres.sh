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
node --import=tsx --test "$(dirname "$0")/pg-integration.test.mjs"
