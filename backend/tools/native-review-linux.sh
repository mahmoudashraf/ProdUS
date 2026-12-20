#!/usr/bin/env bash
# Run as the operator, with non-interactive systemd-run permission. No Docker socket.
set -euo pipefail
case ${1:-} in
  probe|worker-probe) mode=$1; memory_mib=192 ;;
  session) mode=session; memory_mib=300 ;;
  *) echo 'Usage: native-review-linux.sh probe|worker-probe|session /absolute/trusted/bundle' >&2; exit 2 ;;
esac
[[ $# == 2 && "$2" == /* && "$2" =~ ^/[a-zA-Z0-9_./-]+$ ]] || exit 2
base=$(realpath -e -- "$2")
[[ $base == "$2" && -d $base && -x /usr/bin/bwrap && -x /usr/bin/git ]] || exit 2
case $(findmnt -n -o FSTYPE -T "$base") in
  ""|tmpfs|ramfs)
    echo 'Use a disk-backed bundle, not a memory-backed directory.' >&2
    exit 2 ;;
esac
# Leave 1,500,000 KiB free even at the unit's hard limit. The probe loads no model session.
if ! awk -v mib="$memory_mib" '/^MemAvailable:/ { ok = ($2 >= 1500000 + mib * 1024) } END { exit !ok }' /proc/meminfo; then
  echo 'Insufficient spare memory for a native review check.' >&2
  exit 2
fi
exec 9<"$base"
flock -n 9 || { echo 'A check is already using this bundle.' >&2; exit 2; }

# The launcher mounts only reviewed binaries and the synthetic qualification inputs.
# No service credentials, login session, writable host volume or external networking.
[[ -d "$base/openjdk" && ! -L "$base/openjdk" ]] || exit 2
for path in codex rg openjdk/bin/java; do
  [[ -x "$base/$path" && ! -L "$base/$path" ]] || exit 2
done
[[ -d "$base/smoke" && ! -L "$base/smoke" ]] || exit 2
mounts=(
  -p "BindReadOnlyPaths=$base/openjdk:/usr/local/jre"
  -p "BindReadOnlyPaths=$base/codex:/usr/local/bin/codex"
  -p "BindReadOnlyPaths=$base/rg:/usr/local/bin/rg"
  -p "BindReadOnlyPaths=$base/smoke:/usr/local/smoke"
)
if [[ $mode == session ]]; then
  [[ -d "$base/pilot" && ! -L "$base/pilot" && -r "$base/pilot/orders.bundle" ]] || exit 2
  mounts+=(-p "BindReadOnlyPaths=$base/pilot:/usr/local/pilot")
elif [[ $mode == worker-probe ]]; then
  [[ -f "$base/app.jar" && ! -L "$base/app.jar" ]] || exit 2
  marker="$base/review-worker-offline-marker.txt"
  [[ -f "$marker" && ! -L "$marker" && "$(<"$marker")" == offline-qualification-not-a-key ]] || exit 2
  mounts+=(
    -p "BindReadOnlyPaths=$base/app.jar:/usr/local/app.jar"
    -p "BindReadOnlyPaths=$marker:/run/secrets/produs_review_openai_key"
  )
fi
sudo -n systemd-run --pipe --wait --collect --quiet \
  -p DynamicUser=yes -p PrivateNetwork=yes -p PrivateTmp=yes -p PrivateDevices=yes \
  -p ProtectSystem=strict -p ProtectHome=true -p NoNewPrivileges=yes -p CapabilityBoundingSet= \
  -p ProtectKernelTunables=yes -p ProtectKernelModules=yes -p ProtectControlGroups=yes \
  -p ProtectKernelLogs=yes -p RestrictSUIDSGID=yes -p LockPersonality=yes -p ProtectProc=invisible \
  -p LimitCORE=0 -p "MemoryMax=${memory_mib}M" -p CPUQuota=60% -p TasksMax=96 -p RuntimeMaxSec=290 \
  -p 'InaccessiblePaths=-/opt -/var/lib -/srv -/media -/mnt -/root' \
  -p 'TemporaryFileSystem=/run:rw,nosuid,nodev,size=32M' \
  -p 'TemporaryFileSystem=/usr/local:ro' \
  -p 'TemporaryFileSystem=/review:rw,nosuid,nodev,size=32M,mode=1777' \
  "${mounts[@]}" --setenv=HOME=/review/home --setenv=CODEX_HOME=/review/home \
  --working-directory=/review /bin/sh -ec '
    umask 077
    mkdir sessions
    if [ "$1" != session ]; then
      /usr/local/jre/bin/java -Xmx40m -XX:ActiveProcessorCount=1 -cp /usr/local/smoke com.produs.review.RepositoryWorkerSmoke
      if [ "$1" = worker-probe ]; then
        /usr/local/jre/bin/java -Xmx56m -Xss512k -XX:ActiveProcessorCount=1 -XX:+UseSerialGC -XX:TieredStopAtLevel=1 \
          -Dloader.main=com.produs.review.ReviewWorkerBootstrapSmoke -Dloader.path=/usr/local/smoke \
          -cp /usr/local/app.jar org.springframework.boot.loader.launch.PropertiesLauncher
      fi
      test -z "$(ls -A sessions)"
      group=$(cut -d: -f3 /proc/self/cgroup)
      peak=/sys/fs/cgroup$group/memory.peak
      if [ -r "$peak" ]; then echo "Peak bytes: $(cat "$peak")"; fi
    else
      git init -q --bare --initial-branch=main fixture.git
      git -C fixture.git fetch --no-tags --quiet /usr/local/pilot/orders.bundle main:refs/heads/main
      exec /usr/local/jre/bin/java -Xmx72m -XX:ActiveProcessorCount=2 \
        -cp "/usr/local/pilot:/usr/local/pilot/lib/*" com.produs.review.StagingWorker
    fi' native-review "$mode"
exec 9<&-
