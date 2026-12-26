#!/bin/sh
# Local start guard for the remote units, not a substitute for whole-host admission.
set -eu
case "${1:-}" in
  receiver|worker) mib=512 ;;
  studio) mib=256 ;;
  *) exit 2 ;;
esac
awk -v need="$((1500000 + 1024 * mib))" '
  /^MemAvailable:/ { available = $2 }
  END { if (available < need) {
    print "Insufficient stage headroom; aborting before startup." > "/dev/stderr"
    exit 1
  } }
' /proc/meminfo
