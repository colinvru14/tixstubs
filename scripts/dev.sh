#!/bin/bash
# The whole app on your Mac against the local dev database: `npm run dev`.
#   - starts MAMP's MySQL if it isn't running (and stops it again when you quit)
#   - creates the crowdnote_dev database and a demo account the first time
#   - runs the PHP API on 127.0.0.1:8787 (log: .dev/api.log)
#   - runs the React dev server on http://localhost:3000 with live reload; /api/ is forwarded to PHP
# Ctrl+C stops everything. Add --reset to start from a fresh database.
source "$(dirname "$0")/lib.sh"
ensure_config
ensure_mysql
if [ "${1:-}" = "--reset" ]; then reset_db; else ensure_db; fi
port_free 3000 || die "Port 3000 is already in use. Is another dev server running? (lsof -nP -iTCP:3000)"
start_api "$API_PORT"
say "API:  http://127.0.0.1:$API_PORT/api/  (PHP log: .dev/api.log, database: $DB_NAME)"
say "App:  http://localhost:3000   demo logins: demouser and demofriend, password demo-password"
cd "$ROOT"
PORT=3000 "$ROOT/node_modules/.bin/react-scripts" start
