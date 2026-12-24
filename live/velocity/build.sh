#!/usr/bin/env bash
# Build the lobby plugin against velocity.jar. Usage: live/velocity/build.sh VELOCITY_JAR OUTPUT_JAR
set -euo pipefail
here=$(cd -- "$(dirname -- "$0")" && pwd) velocity=$(readlink -f "$1") out=$(readlink -m "$2")
bin="${JAVA_HOME:+$JAVA_HOME/bin/}" tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
"${bin}javac" -proc:none --release 21 -cp "$velocity" -d "$tmp" "$here"/com/minex/breach/*.java
echo '{"id":"breach","name":"Breach","version":"1.0.0","authors":["MineX"],"main":"com.minex.breach.Lobby"}' > "$tmp/velocity-plugin.json"
"${bin}jar" cf "$out" -C "$tmp" .
