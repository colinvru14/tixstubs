#!/bin/bash
# Production build served the way SiteGround serves it, against the local dev database: `npm run preview`.
# Use it for a last check before pushing: same optimized bundle, same /api/ paths, same routing.
source "$(dirname "$0")/lib.sh"
ensure_config
ensure_mysql
ensure_db
say "Building the production bundle"
(cd "$ROOT" && CI=false "$ROOT/node_modules/.bin/react-scripts" build >/dev/null)
PREVIEW_PORT=8090
start_api "$PREVIEW_PORT" build
say "Preview: http://localhost:$PREVIEW_PORT   demo logins: demouser and demofriend, password demo-password   (Ctrl+C to stop)"
open "http://localhost:$PREVIEW_PORT" 2>/dev/null || true
wait
