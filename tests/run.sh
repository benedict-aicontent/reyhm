#!/usr/bin/env bash
# Linux test runner (needs PostgreSQL 16, Node, Python Playwright). Usage: run.sh SIGNATURE_IMAGE OUTDIR
set -euo pipefail
cd "$(dirname "$0")/.."
B=/usr/lib/postgresql/16/bin; D=$(mktemp -d); chown postgres "$D"
as() { su postgres -c "$*"; }
as "$B/initdb -D $D/db -A trust" >/dev/null
as "$B/pg_ctl -D $D/db -o '-k $D -p 5499 -c listen_addresses=' -l $D/log -w start" >/dev/null
export PSQL="psql -h $D -p 5499 -U postgres -d postgres"
trap 'kill ${SERVER:-0} 2>/dev/null || true; as "$B/pg_ctl -D $D/db -m immediate stop" >/dev/null' EXIT
$PSQL -qc "create role anon; create role authenticated;"
$PSQL -q -v ON_ERROR_STOP=1 -f supabase/setup.sql
$PSQL -qc "insert into app_secret values (1, extensions.crypt('test-team-code-123', extensions.gen_salt('bf',10)))"
if $PSQL -qc "set role anon; select * from public.docs" >/dev/null 2>&1; then echo "FAIL: anon can read table"; exit 1; fi
if $PSQL -qc "set role anon; select * from public.app_secret" >/dev/null 2>&1; then echo "FAIL: anon can read code"; exit 1; fi
echo "direct table access blocked"
node --test tests/model.test.mjs
python3 tests/server.py 8765 app & SERVER=$!
sleep 1
python3 tests/e2e.py http://127.0.0.1:8765 "$1" "$2"
