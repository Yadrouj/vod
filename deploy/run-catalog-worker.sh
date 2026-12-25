#!/usr/bin/env bash
# Host checkout only. Use when the Compose maintenance timer is disabled.
# The app's 4 GiB memory budget cannot also accommodate an index rebuild.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
umask 022
mkdir -p .media-cache
export MAINTENANCE_READY_URL=http://127.0.0.1:3000/readyz
export MAINTENANCE_CHECKPOINT_DIR=data/host-refresh-checkpoints
# readyz reports RSS including native allocations, not just the JS heap.
export MAINTENANCE_MAX_MEMORY_MB="${MAINTENANCE_MAX_MEMORY_MB:-3584}"
export MAINTENANCE_POLL_MS=300000
export VOD_SYNC_METADATA_INTERVAL_MS=604800000
export PUBLIC_VOD_BUDGET_MS=960000 CURATED_VOD_BUDGET_MS=420000
export ALTERNATIVE_SOURCE_BUDGET_MS=90000 MELOOBIT_BUDGET_MS=300000
export MUSIC_HEADERS_ONLY=1
export NODE_OPTIONS=--max-old-space-size=3072
export VOD_DATA_DIR="$PWD/public/data"
case "${1:-}" in
  --check|--catalog-now) exec nice -n 15 node scripts/maintenance-scheduler.mjs "$@" ;;
  --daemon)
    if systemctl is-active --quiet sarvnema-maintenance.timer; then
      echo "Existing maintenance timer is active. Skipping duplicate worker." >&2
      exit 1
    fi
    # Singleton for a host login, separate from the per-cycle publication lock.
    # Each check runs fresh code from the checkout. Keep logs private and bounded.
    exec 9>.media-cache/catalog-worker.lock
    flock -n 9 || { echo "Catalog worker already active" >&2; exit 75; }
    printf '%s\n' "$$" > .media-cache/catalog-worker.pid
    trap 'rm -f .media-cache/catalog-worker.pid' EXIT
    umask 077
    log=.media-cache/catalog-worker.log
    touch "$log"
    umask 022
    while ! systemctl is-active --quiet sarvnema-maintenance.timer; do
      if (( $(stat -c %s "$log") > 10485760 )); then
        mv -- "$log" "$log.previous"
        (umask 077; touch "$log")
      fi
      nice -n 15 node scripts/maintenance-scheduler.mjs >>"$log" 2>&1 9>&- || echo "Cycle ended with status $? at $(date -Is)" >>"$log"
      sleep 300 9>&-
    done
    ;;
  *) echo "Expected --check, --daemon or --catalog-now [--jobs=...]" >&2; exit 2 ;;
esac
