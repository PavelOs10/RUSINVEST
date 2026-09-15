#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/opt/rusinvest-online}"
BACKUP_DIR="${BACKUP_DIR:-/opt/backups/postgres}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
COMPOSE=(docker compose -f docker-compose.yml -f docker-compose.prod.yml --env-file .env)
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TARGET="$BACKUP_DIR/rusinvest-$STAMP.dump"
TMP="$TARGET.tmp"

exec 9>"/var/lock/rusinvest-postgres-backup.lock"
flock -n 9 || {
  echo "Backup is already running"
  exit 0
}

install -d -m 700 "$BACKUP_DIR"
cd "$APP_DIR"
trap 'rm -f "$TMP"' EXIT

"${COMPOSE[@]}" exec -T postgres \
  pg_dump -U rusinvest -d rusinvest --format=custom --compress=9 >"$TMP"

test "$(stat -c %s "$TMP")" -gt 1024
"${COMPOSE[@]}" exec -T postgres pg_restore --list <"$TMP" >/dev/null
mv "$TMP" "$TARGET"
chmod 600 "$TARGET"
sha256sum "$TARGET" >"$TARGET.sha256"

find "$BACKUP_DIR" -type f \
  \( -name 'rusinvest-*.dump' -o -name 'rusinvest-*.dump.sha256' \) \
  -mtime "+$RETENTION_DAYS" -delete

echo "Backup created: $TARGET"
