#!/bin/bash
# Local dev database tools.
#   npm run dev:reset-db   drop crowdnote_dev, recreate the tables and the demo account
#   npm run dev:db         open a mysql prompt on crowdnote_dev
source "$(dirname "$0")/lib.sh"
ensure_config
ensure_mysql
case "${1:-}" in
  reset) reset_db; say "Fresh database ready. Demo logins: demouser and demofriend, password demo-password" ;;
  shell) ensure_db >/dev/null; mysql_cli "$DB_NAME" ;;
  *) die "usage: dev-db.sh reset|shell" ;;
esac
