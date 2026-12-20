#!/usr/bin/env bash
# Give the broadcast its own private X server. Never capture the operator's desktop.
set -euo pipefail
cd "$(dirname -- "$0")/.."
umask 077
mkdir -p build/stream
exec 9>build/broadcast.lock
flock -n 9 || { echo 'A camera is already broadcasting.' >&2; exit 1; }
unset WAYLAND_DISPLAY
export HORIZON_NO_AUDIO=1
exec xvfb-run -a -s '-screen 0 1280x720x24 -nolisten tcp' node broadcast/camera.cjs "$@"
