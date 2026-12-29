#!/bin/bash
# A daily copy of the live site's database and uploads (profile photos, photos and videos), kept on your Mac for 30 days.
#
#   bash scripts/backup.sh install   copies this script next to the backups and runs it from there every hour. It does
#                                    nothing once the day's backup is made, so a Mac that was asleep or off catches up.
#   bash scripts/backup.sh           makes today's backup now, if there isn't one
#   bash scripts/backup.sh remove    stops running it. The backups stay
#
# Settings: ~/.config/crowdnote/backup.cnf (not in this repo), with
#   ssh_login=<user>@<host>   ssh_port=18765   ssh_key=<path to the private key>
#   site=crowdnote.colinmatti.com
# Each backup is ~/CrowdNote-backups/<day>/ with database.sql.gz and uploads/. They hold people's personal information.
# To put a database back: gunzip -c database.sql.gz | mysql <an empty database>
set -euo pipefail
umask 077
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
DIR="$HOME/CrowdNote-backups"
CONFIG="$HOME/.config/crowdnote/backup.cnf"
LABEL=com.crowdnote.backup
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
KEEP_DAYS=30

setting() { sed -n "s/^$1=//p" "$CONFIG" | head -1; }

if [ "${1:-}" = remove ]; then
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"
  echo "The daily backup is off. What's in $DIR stays."
  exit
fi

[ -f "$CONFIG" ] || { echo "Settings are missing: $CONFIG (see the top of this script)" >&2; exit 1; }
mkdir -p "$DIR"

if [ "${1:-}" = install ]; then
  here="$(cd "$(dirname "$0")" && pwd)"
  cp "$here/backup.sh" "$DIR/backup.sh"
  cp "$here/../.github/siteground_known_hosts" "$DIR/known_hosts"
  mkdir -p "$(dirname "$PLIST")"
  cat > "$PLIST" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$DIR/backup.sh</string></array>
  <key>RunAtLoad</key><true/>
  <key>StartInterval</key><integer>3600</integer>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>$DIR/backup.log</string>
  <key>StandardErrorPath</key><string>$DIR/backup.log</string>
</dict></plist>
XML
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$PLIST"
  echo "Backing up every day to $DIR. What it does goes in $DIR/backup.log."
  exit
fi

today=$(date +%F)
[ -d "$DIR/$today" ] && exit 0
# only one at a time; the lock of one that was cut off (the Mac shut down) names a process that's gone
if ! mkdir "$DIR/.running" 2>/dev/null; then
  other=$(cat "$DIR/.running/pid" 2>/dev/null || true)
  if [ -n "$other" ] && ps -p "$other" -o command= | grep -q backup.sh; then exit 0; fi
  rm -rf "$DIR/.running"; mkdir "$DIR/.running"
fi
echo $$ > "$DIR/.running/pid"
new="$DIR/.new"
rm -rf "$new"; mkdir "$new"

finish() {
  code=$?
  rm -rf "$DIR/.running"
  [ "$code" = 0 ] && return
  rm -rf "$new"
  echo "$(date '+%F %T') it didn't work ($code)"
  # it tries again in an hour, so only speak up once two days have gone by without one, and once a day
  if [ -z "$(find "$DIR" -maxdepth 1 -name '20*' -mtime -2)" ] && [ "$(cat "$DIR/.told" 2>/dev/null)" != "$today" ]; then
    echo "$today" > "$DIR/.told"
    osascript -e 'display notification "CrowdNote hasn’t been backed up for two days. See backup.log in CrowdNote-backups." with title "CrowdNote backup"' || true
  fi
}
trap finish EXIT
trap 'exit 1' INT TERM HUP

login=$(setting ssh_login); port=$(setting ssh_port); key=$(setting ssh_key)
ssh_options=(-p "$port" -i "$key" -o "UserKnownHostsFile=$DIR/known_hosts" -o StrictHostKeyChecking=yes -o BatchMode=yes -o ConnectTimeout=30 -o ServerAliveInterval=30)
on_server() { ssh "${ssh_options[@]}" "$login" "$1"; }

# mysqldump doesn't know the config's "database" line, so it gets the rest of the file and the name by itself
on_server 'set -e -o pipefail; umask 077; c=~/.crowdnote-db.cnf; login=$(mktemp ~/.backup-login.XXXXXX); trap "rm -f $login" EXIT
  sed -n "/^\[client\]/,/^\[crowdnote\]/p" $c | grep -v "^database" > "$login"
  mysqldump --defaults-extra-file="$login" --single-transaction --quick --no-tablespaces --set-gtid-purged=OFF "$(sed -n "s/^database=//p" $c | head -1)" | gzip' > "$new/database.sql.gz"
# a dump that was cut short doesn't have this last line
gunzip -c "$new/database.sql.gz" | tail -1 | grep -q '^-- Dump completed'

# start from yesterday's files, so only new ones are downloaded; a clone takes no room for what's the same
last=$(find "$DIR" -maxdepth 1 -name '20*' | sort | tail -1)
if [ -n "$last" ] && [ -d "$last/uploads" ]; then cp -Rcp "$last/uploads" "$new/uploads"; else mkdir "$new/uploads"; fi
uploads=$(on_server 'sed -n "s/^upload_dir=//p" ~/.crowdnote-db.cnf | head -1')
[ -n "$uploads" ]
rsync -rt --delete --exclude=/media/tmp/ -e "ssh -p $port -i '$key' -o 'UserKnownHostsFile=$DIR/known_hosts' -o StrictHostKeyChecking=yes -o BatchMode=yes -o ConnectTimeout=30" "$login:$uploads/" "$new/uploads/"

mv "$new" "$DIR/$today"
touch "$DIR/$today" # its age is counted from now
find "$DIR" -maxdepth 1 -type d -name '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' -mtime "+$KEEP_DAYS" -exec rm -rf {} +
# the site emails a warning if this stops coming (api/lib/errors.php)
on_server 'c=~/.crowdnote-db.cnf; mysql --defaults-extra-file=$c -e "REPLACE INTO site_state (name, value) VALUES (\"backup_at\", UNIX_TIMESTAMP())"' || echo "couldn't tell the site"
echo "$(date '+%F %T') done: database $(du -h "$DIR/$today/database.sql.gz" | cut -f1 | tr -d ' '), $(find "$DIR/$today/uploads" -type f | wc -l | tr -d ' ') files"
