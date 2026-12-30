#!/usr/bin/env bash
# Automatic backup every day at 00:00 (Africa/Kigali), kept for 30 days in ~/backups/rpms.
#   ./scripts/auto-backup.sh install   set it up on this server (asks for sudo) and make one backup now
#   ./scripts/auto-backup.sh status    next run, last result and the newest backups
#   ./scripts/auto-backup.sh run       what the timer runs: one backup, then removes automatic backups older than 30 days
# Change the defaults at install time, e.g. KEEP_DAYS=60 BACKUP_DIR=/mnt/disk/rpms ./scripts/auto-backup.sh install
set -euo pipefail
cd "$(dirname "$0")/.."
APP="$PWD"
BACKUP_DIR="${BACKUP_DIR:-$HOME/backups/rpms}"
KEEP_DAYS="${KEEP_DAYS:-30}"
case "$BACKUP_DIR" in /*) ;; *) echo "BACKUP_DIR must be a full path (starting with /)" >&2; exit 1 ;; esac
case "$KEEP_DAYS" in ''|*[!0-9]*|0) echo "KEEP_DAYS must be a whole number of at least 1" >&2; exit 1 ;; esac

newest() { ls -lht "$BACKUP_DIR" 2>/dev/null | head -7; }

case "${1:-}" in
  run)
    mkdir -p "$BACKUP_DIR"
    # A failed backup stops here (set -e), so old copies are only removed once a new one is safe.
    ./scripts/backup.sh "$BACKUP_DIR"
    find "$BACKUP_DIR" -maxdepth 1 -type f \( -name '*-[0-9]*-[0-9]*.sql.gz' -o -name 'documents-[0-9]*-[0-9]*.tar.gz' \) -mtime "+$KEEP_DAYS" -print -delete
    ;;
  install)
    command -v systemctl >/dev/null || { echo "This server does not use systemd; add a cron job instead (see docs/DEPLOYMENT.md)." >&2; exit 1; }
    [ "$(id -u)" -ne 0 ] || { echo "Run this as the user that owns the application, not as root." >&2; exit 1; }
    NODE="$(command -v node)" || { echo "node was not found." >&2; exit 1; }
    sudo tee /etc/systemd/system/rpms-backup.service >/dev/null <<UNIT
[Unit]
Description=RPMS backup (database and documents)
After=network.target

[Service]
Type=oneshot
User=$(id -un)
WorkingDirectory=$APP
Environment="PATH=$(dirname "$NODE"):/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
Environment="BACKUP_DIR=$BACKUP_DIR" "KEEP_DAYS=$KEEP_DAYS"
ExecStart=/usr/bin/env bash "$APP/scripts/auto-backup.sh" run
UNIT
    sudo tee /etc/systemd/system/rpms-backup.timer >/dev/null <<'UNIT'
[Unit]
Description=RPMS backup every day at 00:00 Rwanda time

[Timer]
OnCalendar=*-*-* 00:00:00 Africa/Kigali
AccuracySec=1s
# If the server was off at midnight, back up as soon as it starts.
Persistent=true

[Install]
WantedBy=timers.target
UNIT
    sudo systemctl daemon-reload
    sudo systemctl enable --now rpms-backup.timer
    echo "Making one backup now to check that it works..."
    sudo systemctl start rpms-backup.service || { echo "The backup FAILED. Details:" >&2; sudo journalctl -u rpms-backup.service -n 20 --no-pager >&2; exit 1; }
    echo "OK. Automatic backup is on: every day at 00:00 Rwanda time, kept $KEEP_DAYS days in $BACKUP_DIR"
    systemctl list-timers rpms-backup.timer --no-pager
    newest
    ;;
  status)
    systemctl list-timers rpms-backup.timer --no-pager
    systemctl show rpms-backup.service -p Result -p ExecMainExitTimestamp
    newest
    ;;
  *) sed -n '2,6p' "$0"; exit 1 ;;
esac
