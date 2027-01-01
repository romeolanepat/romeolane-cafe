#!/usr/bin/env bash
# Builds a throwaway local database, applies the migrations, runs the attack tests, then checks the rollbacks.
# Needs: PostgreSQL server binaries, and deno on PATH (or set DENO=...).
set -euo pipefail
cd "$(dirname "$0")/../.."
BIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}
DENO=${DENO:-deno}
D=$(mktemp -d); PORT=54329
asdb() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$D"
asdb "$BIN/initdb -D $D/data -U postgres -A trust >/dev/null"
asdb "$BIN/pg_ctl -D $D/data -o '-p $PORT -k $D -c listen_addresses=127.0.0.1' -l $D/log start >/dev/null"
trap 'asdb "$BIN/pg_ctl -D $D/data stop >/dev/null"; rm -rf -- "$D"' EXIT
sql() { psql -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $PORT -U postgres -d postgres "$@"; }
open_to_anon() { sql -tAc "select has_function_privilege('anon','public.create_booking(text,text,text,date,time,integer,text,text,text,uuid)','execute')"; }

sql -f tests/phase1/baseline.sql
echo "before migrations, anon may call create_booking: $(open_to_anon)"
sql -f supabase/migrations/20270101000001_phase1a_guarded_booking.sql
sql -f supabase/migrations/20270101000002_phase1b_revoke_direct_writes.sql
echo "after migrations,  anon may call create_booking: $(open_to_anon)"
TEST_DB="postgres://postgres@127.0.0.1:$PORT/postgres" "$DENO" test --allow-all --no-check tests/phase1/api.test.ts

sql -f supabase/rollback/20270101000002_phase1b_down.sql
echo "after rollback 1b, anon may call create_booking: $(open_to_anon)"
sql -f supabase/rollback/20270101000001_phase1a_down.sql
echo "after rollback 1a, private schema exists: $(sql -tAc "select count(*) from pg_namespace where nspname='private'")"
