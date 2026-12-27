#!/usr/bin/env bash
# Nightly backup of the database, the uploads and the key material.
#   backup.sh once   take one backup now
#   backup.sh loop   take one now if today has none, then one every day at BACKUP_HOUR_UTC
#
# Layout under /backups:
#   data/<UTC timestamp>/db.dump, uploads.tar.gz, SHA256SUMS
#   keys/env                       the settings file that holds the secrets
# Keep keys/ apart from data/ when copying off-site: whoever has both can read everything.
set -euo pipefail

ROOT=/backups
KEEP_DAYS="${KEEP_DAYS:-14}"
HOUR="${BACKUP_HOUR_UTC:-9}"
# The clock of a machine that has just started may be days off, until it has asked the network for the time.
CLOCK_SETTLES_S=600
TRY_AGAIN_S=600

take_backup() {
  local stamp dest tmp
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  dest="$ROOT/data/$stamp"
  tmp="$dest.partial"
  trap "rm -rf '$tmp' || true" EXIT
  mkdir -p "$tmp" "$ROOT/keys"

  pg_dump --format=custom --no-owner --no-privileges --file="$tmp/db.dump"
  # A dump that cannot be listed cannot be restored, so check before keeping it.
  pg_restore --list "$tmp/db.dump" > /dev/null
  tar -C /data -czf "$tmp/uploads.tar.gz" uploads
  (cd "$tmp" && sha256sum db.dump uploads.tar.gz > SHA256SUMS)
  install -m 600 /keys/env "$ROOT/keys/env"

  # From here on there is one, whatever becomes of the rest.
  mv "$tmp" "$dest"
  remove_old || echo "$(date -u +%FT%TZ) old backups could not be removed" >&2
  echo "$(date -u +%FT%TZ) backup written to $dest ($(du -sh "$dest" | cut -f1))"
}

# Keeps those of the last KEEP_DAYS days that have any, and removes only this script's own dated folders. By their age,
# a clock that is wrong or a long pause would have all of them go but the newest.
remove_old() {
  local days day
  days="$(ls "$ROOT/data" | grep -Ex '20[0-9]{6}T[0-9]{6}Z' | cut -c1-8 | sort -ru | tail -n "+$((KEEP_DAYS + 1))")"
  for day in $days; do rm -rf "$ROOT/data/$day"T??????Z; done
}

# Each try is a process of its own, which ends at the first thing that goes wrong. A function that is asked whether it
# worked goes on after that in bash, and half a dump would pass for a backup.
back_up_until_it_works() {
  until bash "$0" once; do
    echo "$(date -u +%FT%TZ) BACKUP FAILED, next try in $((TRY_AGAIN_S / 60)) minutes" >&2
    sleep "$TRY_AGAIN_S"
  done
}

# When the machine comes up, Docker starts this at once, whether the database is there yet or not.
wait_after_start() {
  local up
  up="$(cut -d. -f1 /proc/uptime)"
  if [ "$up" -lt "$CLOCK_SETTLES_S" ]; then sleep "$((CLOCK_SETTLES_S - up))"; fi
  until pg_isready --quiet; do sleep 2; done
}

has_backup_today() {
  compgen -G "$ROOT/data/$(date -u +%Y%m%d)T*Z" > /dev/null
}

seconds_until_next_run() {
  local now target
  now="$(date -u +%s)"
  target="$(date -u -d "today ${HOUR}:00" +%s)"
  if [ "$target" -le "$now" ]; then target="$(date -u -d "tomorrow ${HOUR}:00" +%s)"; fi
  echo $((target - now))
}

case "${1:-once}" in
  once)
    take_backup
    ;;
  loop)
    mkdir -p "$ROOT/data"
    wait_after_start
    # What one left that was cut off. It is in nobody's way, so it is no reason to stop here.
    rm -rf "$ROOT"/data/20*Z.partial || true
    if ! has_backup_today; then back_up_until_it_works; fi
    while true; do
      sleep "$(seconds_until_next_run)"
      back_up_until_it_works
    done
    ;;
  *)
    echo "usage: backup.sh once|loop" >&2
    exit 2
    ;;
esac
