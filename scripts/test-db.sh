#!/usr/bin/env bash
# Aplica as migrations num Postgres local descartável e roda os testes de RLS.
# Uso: PGHOST=/tmp/pg PGPORT=54329 PGUSER=postgres ./scripts/test-db.sh
set -euo pipefail
DB=modus_leads_test_$$
createdb "$DB"
trap 'dropdb --if-exists "$DB"' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/auth_stub.sql
for f in supabase/migrations/*.sql; do psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f"; done
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/rls_test.sql
