#!/usr/bin/env bash
# Local-only real PostgreSQL permission probe. Never uses an existing cluster.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d /tmp/todo-rls-test.XXXXXX)"
port=54831
cleanup(){ pg_ctl -D "$tmp/data" -m fast -w stop >/dev/null 2>&1 || true; rm -rf -- "$tmp"; }
trap cleanup EXIT
mkdir "$tmp/socket"
initdb -D "$tmp/data" --auth=trust --no-locale -U todo_rls_owner >/dev/null
pg_ctl -D "$tmp/data" -l "$tmp/postgres.log" -o "-k $tmp/socket -c listen_addresses='' -p $port -c wal_level=logical" -w start >/dev/null
sql(){ psql -X -h "$tmp/socket" -p "$port" -U todo_rls_owner -d postgres -v ON_ERROR_STOP=1 "$@"; }
sql <<'SQL'
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to authenticated,anon;
grant execute on function auth.uid() to authenticated,anon;
create publication supabase_realtime;
SQL
for migration in "$root"/supabase/migrations/*.sql; do sql -f "$migration"; done
sql -f "$root/tests/sql/workspace-rls.sql"
