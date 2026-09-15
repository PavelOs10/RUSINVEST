#!/usr/bin/env bash
set -Eeuo pipefail

cat >/etc/cron.d/rusinvest-postgres-backup <<'CRON'
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
30 2 * * * root /bin/bash /opt/rusinvest-online/deploy/backup-postgres.sh >>/var/log/rusinvest-postgres-backup.log 2>&1
30 3 * * 0 root /bin/bash /opt/rusinvest-online/deploy/verify-backup-restore.sh >>/var/log/rusinvest-postgres-restore-check.log 2>&1
CRON

chmod 600 /etc/cron.d/rusinvest-postgres-backup
systemctl enable --now cron
echo "Daily PostgreSQL backup scheduled for 02:30 server time"
