#!/usr/bin/env bash
# Puts a private copy of the live log into the local Postgres, to try a change on what somebody really wrote.
#   scripts/copy-log.sh [database]      lml_own_live unless you name another one. It is made anew each time.
# It only reads on the server. Logins, the keys of connections and shared pages stay there, and nothing but that
# database is left on this machine. What to do with it: pnpm --filter @forget-me-not/server log:try
# Nothing that is in it belongs into this repository, which is public.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077

HOST="${LOG_HOST:-media-server}"
NAME="${1:-lml_own_live}"
if ! [[ "$NAME" =~ ^lml_own_[a-z0-9_]+$ ]]; then
  echo "Call it lml_own_ and something, so that no other database is replaced."
  exit 2
fi
STAYS="session account verification connector_accounts shares"

local_db() { docker compose -f compose.dev.yaml exec -T db "$@"; }
dump="$(mktemp)"
trap 'rm -f "$dump"' EXIT

without="$(for table in $STAYS; do printf ' --exclude-table-data=public.%s' "$table"; done)"
ssh -o ConnectTimeout=10 "$HOST" "cd ~/clio && docker compose exec -T db pg_dump -U lml -d lml -Fc --no-owner --no-privileges$without" </dev/null > "$dump"
local_db psql -q -U lml -d postgres -v ON_ERROR_STOP=1 -c "set client_min_messages = warning" -c "drop database if exists $NAME with (force)" -c "create database $NAME" </dev/null
local_db pg_restore -U lml -d "$NAME" --no-owner --no-privileges --exit-on-error < "$dump"

for table in $STAYS; do
  left="$(local_db psql -U lml -d "$NAME" -At -c "select count(*) from $table" </dev/null)"
  if [ "$left" != "0" ]; then
    local_db psql -q -U lml -d postgres -c "drop database $NAME with (force)" </dev/null
    echo "The copy had $left rows of $table in it, so it was deleted again."
    exit 1
  fi
done
echo "$NAME has $(local_db psql -U lml -d "$NAME" -At -c "select (select count(*) from notes) || ' notes and ' || (select count(*) from entries) || ' entries'" </dev/null)."
