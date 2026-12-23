#!/bin/bash
# Checks the live site after a deploy. Every check runs, and any that fails makes the deploy fail.
#   smoke-test.sh <the build's main script, e.g. static/js/main.1a2b3c.js> <commit>
site=${SITE:-https://crowdnote.colinmatti.com}
failed=0
ok() { echo "ok: $1"; }
bad() { echo "FAILED: $1"; failed=1; }

page=$(curl -sS -m 30 "$site/?deploy=$2")
if [[ $page == *'id="root"'* && $page == *"$1"* ]]; then ok "this build is being served"
else bad "the home page isn't this build ($1). It starts: ${page:0:200}"; fi

# Logged out, the API must answer 401 with JSON (not the React page, not a PHP error).
answer=$(curl -sS -m 30 -w ' %{http_code}' "$site/api/me/")
if [[ $answer == *'"Not logged in"'*' 401' ]]; then ok "the API is up"; else bad "api/me/ answered: ${answer:0:300}"; fi

# Apple reads this to let invite links open the iPhone app.
links=$(curl -sS -m 30 -w ' %{http_code}' "$site/.well-known/apple-app-site-association")
if [[ $links == *'"applinks"'*' 200' ]]; then ok "app links are up"; else bad "app links are missing: ${links:0:200}"; fi

# Shared PHP code must not be reachable directly.
lib=$(curl -sS -m 30 -o /dev/null -w '%{http_code}' "$site/api/lib/bootstrap.php")
if [[ $lib == 403 || $lib == 404 ]]; then ok "api/lib is closed ($lib)"; else bad "api/lib/bootstrap.php answered $lib"; fi

exit $failed
