# Shared setup for the local development scripts (sourced by dev.sh, preview.sh, dev-db.sh, api-test.sh).
# Uses MAMP's MySQL and PHP. Override with MAMP_DIR, PHP_BIN or CROWDNOTE_CONFIG if yours live elsewhere.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MAMP="${MAMP_DIR:-/Applications/MAMP}"
API_PORT=8787 # must match "proxy" in package.json (MAMP's own Apache uses 8888)
export CROWDNOTE_CONFIG="${CROWDNOTE_CONFIG:-$HOME/.config/crowdnote/local-dev.cnf}"
STARTED_MYSQL=0
BG_PIDS=()

say() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
die() { printf '\033[1;31merror:\033[0m %s\n' "$*" >&2; exit 1; }

find_php() {
  if [ -n "${PHP_BIN:-}" ]; then echo "$PHP_BIN"; return; fi
  local dir
  dir=$(ls -d "$MAMP"/bin/php/php8.* 2>/dev/null | sort -V | tail -1 || true)
  if [ -n "$dir" ] && [ -x "$dir/bin/php" ]; then echo "$dir/bin/php"; return; fi
  command -v php || die "PHP 8 not found. Install MAMP or set PHP_BIN=/path/to/php."
}
PHP="$(find_php)"
MYSQL="$MAMP/Library/bin/mysql"

# Writes a local config for MAMP's default MySQL login if there isn't one yet.
ensure_config() {
  [ -f "$CROWDNOTE_CONFIG" ] && return
  say "Creating local config $CROWDNOTE_CONFIG"
  mkdir -p "$(dirname "$CROWDNOTE_CONFIG")"
  (umask 077; cat > "$CROWDNOTE_CONFIG" <<EOF
# CrowdNote local development config (MAMP MySQL). Never use production values here.
[client]
user=root
password=root
database=crowdnote_dev
socket=$MAMP/tmp/mysql/mysql.sock

[crowdnote]
session_dir=$(dirname "$CROWDNOTE_CONFIG")/dev-sessions
# Profile photos are kept here (outside the repo, like the sessions).
upload_dir=$(dirname "$CROWDNOTE_CONFIG")/dev-uploads
# Invites by email are written here instead of being sent.
mail_dir=$(dirname "$CROWDNOTE_CONFIG")/dev-mail
# So are the iPhone app's notifications.
push_dir=$(dirname "$CROWDNOTE_CONFIG")/dev-push
# Optional: API keys for setlists and artist photos. Leave blank to skip those features.
setlistfm_key=
ticketmaster_key=
# Who has the import from setlist.fm, a beta: usernames with commas between them, or * for everyone.
beta_setlistfm_import=*
# Optional: Connect Spotify (see the README).
spotify_client_id=
spotify_client_secret=
EOF
  )
}

# Reads a value from the config's [client] group.
cfg() {
  awk -F= -v key="$1" '
    /^\[/ { group = $0; next }
    group == "[client]" && $1 == key { sub(/^[^=]*=/, ""); print; exit }
  ' "$CROWDNOTE_CONFIG"
}

DB_NAME=""
mysql_cli() { # mysql_cli [db] [args...] — runs the mysql client with the config's login
  local db="$1"; shift
  local conn=(-u "$(cfg user)")
  local host port
  host="$(cfg host)"; port="$(cfg port)"
  if [ -n "$(cfg socket)" ]; then conn+=(--socket="$(cfg socket)"); else conn+=(-h "${host:-127.0.0.1}" -P "${port:-3306}"); fi
  [ -n "$db" ] && conn+=("$db")
  MYSQL_PWD="$(cfg password)" "$MYSQL" "${conn[@]}" "$@"
}

ensure_mysql() {
  [ -x "$MYSQL" ] || die "MySQL client not found at $MYSQL. Install MAMP or set MAMP_DIR."
  DB_NAME="$(cfg database)"
  case "$DB_NAME" in
    *_dev) ;;
    *) die "The database in $CROWDNOTE_CONFIG is '$DB_NAME'. These scripts only touch databases ending in _dev." ;;
  esac
  if mysql_cli "" -e 'SELECT 1' >/dev/null 2>&1; then return; fi
  say "Starting MAMP's MySQL"
  "$MAMP/bin/startMysql.sh" >/dev/null 2>&1 || true
  for _ in $(seq 1 30); do
    if mysql_cli "" -e 'SELECT 1' >/dev/null 2>&1; then STARTED_MYSQL=1; return; fi
    sleep 1
  done
  die "MySQL didn't start. Try opening the MAMP app and clicking Start, then run this again."
}

# Creates the dev database and any missing tables; adds the demo and friend accounts if they're missing.
ensure_db() {
  mysql_cli "" -e "CREATE DATABASE IF NOT EXISTS \`$DB_NAME\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
  mysql_cli "$DB_NAME" < "$ROOT/db/schema.sql"
  mysql_cli "$DB_NAME" < "$ROOT/db/migrations.sql"
  "$PHP" "$ROOT/scripts/seed-dev.php"
}

reset_db() {
  say "Resetting database $DB_NAME (local only)"
  mysql_cli "" -e "DROP DATABASE IF EXISTS \`$DB_NAME\`"
  ensure_db
}

port_free() { ! lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }

# start_api PORT [build]: runs the API (and, with "build", the built site) like SiteGround does.
start_api() {
  local port="$1" mode="${2:-}"
  port_free "$port" || die "Port $port is already in use. Is another dev server running? (lsof -nP -iTCP:$port)"
  mkdir -p "$ROOT/.dev"
  SERVE_BUILD="$([ "$mode" = build ] && echo 1 || echo '')" \
    "$PHP" -S "127.0.0.1:$port" -t "$ROOT" "$ROOT/scripts/dev-router.php" >> "$ROOT/.dev/api.log" 2>&1 &
  BG_PIDS+=($!)
  for _ in $(seq 1 20); do
    curl -s -o /dev/null "http://127.0.0.1:$port/api/me/" && return
    sleep 0.25
  done
  die "The PHP server didn't start. See .dev/api.log"
}

cleanup() {
  for pid in "${BG_PIDS[@]:-}"; do [ -n "$pid" ] && kill "$pid" 2>/dev/null || true; done
  if [ "$STARTED_MYSQL" = 1 ]; then
    say "Stopping MAMP's MySQL"
    MYSQL_PWD="$(cfg password)" "$MAMP/Library/bin/mysqladmin" -u "$(cfg user)" --socket="$(cfg socket)" shutdown >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM
