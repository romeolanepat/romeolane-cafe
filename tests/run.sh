#!/usr/bin/env bash
# Builds a throwaway local database, applies the migrations, runs the server tests, then checks every rollback.
# The schedule migration (2c) needs pg_cron and is not run here. Needs PostgreSQL server binaries and deno (or DENO=...).
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}
DENO=${DENO:-deno}
D=$(mktemp -d); PORT=54329
asdb() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$D"
asdb "$BIN/initdb -D $D/data -U postgres -A trust >/dev/null"
asdb "$BIN/pg_ctl -D $D/data -o '-p $PORT -k $D -c listen_addresses=127.0.0.1' -l $D/log start >/dev/null"
trap 'asdb "$BIN/pg_ctl -D $D/data stop >/dev/null"; rm -rf -- "$D"' EXIT
sql() { psql -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $PORT -U postgres -d postgres "$@"; }
schema() { pg_dump -s -h 127.0.0.1 -p $PORT -U postgres -d postgres | grep -v '^\\\(un\)\?restrict'; }

sql -f tests/phase1/baseline.sql -f tests/phase2/baseline2.sql
for f in supabase/migrations/202701010*.sql supabase/migrations/20270102000001_*.sql supabase/migrations/20270102000002_*.sql; do sql -f "$f"; done
TEST_DB="postgres://postgres@127.0.0.1:$PORT/postgres" "$DENO" test --allow-all --no-check tests/phase1/api.test.ts tests/phase2/payments.test.ts

sql -c "delete from public.bookings"
sql -f supabase/rollback/20270102000002_phase2b_down.sql -f supabase/rollback/20270102000001_phase2a_down.sql
echo "rollback 2: ok"
sql -f supabase/rollback/20270101000002_phase1b_down.sql -f supabase/rollback/20270101000001_phase1a_down.sql >/dev/null 2>&1
echo "rollback 1: ok"
