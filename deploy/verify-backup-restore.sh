#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/opt/rusinvest-online}"
BACKUP_DIR="${BACKUP_DIR:-/opt/backups/postgres}"
LATEST=""
for candidate in "$BACKUP_DIR"/rusinvest-*.dump; do
  [[ -f "$candidate" ]] || continue
  if [[ -z "$LATEST" || "$candidate" -nt "$LATEST" ]]; then
    LATEST="$candidate"
  fi
done
test -n "$LATEST"
sha256sum -c "$LATEST.sha256"

CHECK_DB="rusinvest_restore_check_$(date -u +%Y%m%d%H%M%S)"
COMPOSE=(docker compose -f docker-compose.yml -f docker-compose.prod.yml --env-file .env)
cd "$APP_DIR"

cleanup() {
  "${COMPOSE[@]}" exec -T postgres dropdb -U rusinvest --if-exists "$CHECK_DB" >/dev/null 2>&1 || true
}
trap cleanup EXIT

"${COMPOSE[@]}" exec -T postgres createdb -U rusinvest "$CHECK_DB"
"${COMPOSE[@]}" exec -T postgres pg_restore -U rusinvest -d "$CHECK_DB" --no-owner --no-privileges <"$LATEST"
"${COMPOSE[@]}" exec -T postgres \
  psql -U rusinvest -d "$CHECK_DB" -v ON_ERROR_STOP=1 -Atc \
  "SELECT current_database(), count(*) FROM information_schema.tables WHERE table_schema='public';"

echo "Restore verification passed: $LATEST"
