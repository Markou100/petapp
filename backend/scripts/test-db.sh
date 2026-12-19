#!/usr/bin/env bash
# Starts or stops a throwaway local Postgres for the backend tests.
set -euo pipefail

# Postgres refuses to start under some macOS locale settings
export LC_ALL=C

cmd="${1:-}"
dir="$(cd "$(dirname "$0")/.." && pwd)/.tmp/pg"
port=54329
db=petapp_test

bin=""
if command -v initdb >/dev/null 2>&1 && command -v pg_ctl >/dev/null 2>&1; then
  bin="$(dirname "$(command -v pg_ctl)")"
elif [ -x /opt/homebrew/opt/postgresql@15/bin/pg_ctl ]; then
  bin=/opt/homebrew/opt/postgresql@15/bin
else
  echo "Postgres tools (initdb, pg_ctl) not found. Install PostgreSQL 15 or set TEST_DATABASE_URL to an existing database." >&2
  exit 1
fi

case "$cmd" in
  start)
    if [ ! -f "$dir/PG_VERSION" ]; then
      mkdir -p "$dir"
      "$bin/initdb" -D "$dir" -U "$(whoami)" --auth=trust --locale=C --encoding=UTF8 >/dev/null
    fi
    if ! "$bin/pg_ctl" -D "$dir" status >/dev/null 2>&1; then
      "$bin/pg_ctl" -D "$dir" -o "-p $port -k '$dir' -c listen_addresses=localhost" -l "$dir/server.log" -w start >/dev/null
    fi
    if ! "$bin/psql" -h localhost -p "$port" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$db'" | grep -q 1; then
      "$bin/createdb" -h localhost -p "$port" "$db"
    fi
    echo "Test database ready: postgresql://localhost:$port/$db"
    ;;
  stop)
    if [ -f "$dir/PG_VERSION" ] && "$bin/pg_ctl" -D "$dir" status >/dev/null 2>&1; then
      "$bin/pg_ctl" -D "$dir" -m fast -w stop >/dev/null
    fi
    echo "Test database stopped"
    ;;
  *)
    echo "Usage: $0 start|stop" >&2
    exit 1
    ;;
esac
