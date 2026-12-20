#!/usr/bin/env bash
# Start a separate private match. Never point this script at an SMP world.
set -euo pipefail
base=$(cd -- "$(dirname -- "$0")/.." && pwd)
java="${JAVA_HOME:+$JAVA_HOME/bin/}java"
dest="${1:?Pass a new instance directory}"
umask 077
if [[ ! -e "$dest" ]]; then
  : "${MC26_HOME:?Set MC26_HOME to the directory with your Java 26.3 server.jar and accepted eula.txt}"
  test -f "$MC26_HOME/server.jar"
  grep -qx 'eula=true' "$MC26_HOME/eula.txt" || { echo "Review the Minecraft server EULA before starting." >&2; exit 1; }
  mkdir -m 700 "$dest"
  cp "$MC26_HOME/server.jar" "$MC26_HOME/eula.txt" "$dest/"
  touch "$dest/.mx-26.3"
fi
test -f "$dest/.mx-26.3" || { echo "Use a new directory or an existing MineX Web Decoy instance." >&2; exit 1; }
cd "$dest"
exec 7>.server-lock
flock -n 7 || { echo "This instance is already running." >&2; exit 1; }
cp "$base/tools/arena.properties" server.properties
python3 "$base/tools/players.py" "$PWD"
pack=arenamx/datapacks/minex
mkdir -p "$pack"
cp -R "$base/pack/." "$pack/"
source="$base/build/imported/arena.mcfunction"
if [[ -f "$source" && "${MX_MAP:-imported}" != practice ]]; then
  cp "$source" "$pack/data/mx/function/arena.mcfunction"
  echo 'Map: imported arena'
else
  echo 'Map: Skyline practice arena'
fi
# Only this launcher opts a fresh world into installation. A standalone pack remains inert.
echo '{"values":["mx:boot"]}' > "$pack/data/minecraft/tags/function/load.json"
cat > "$pack/data/mx/function/boot.mcfunction" <<'BOOT'
execute unless data storage mx:match ready run function mx:install
execute if data storage mx:match {ready:0b} run schedule function mx:prepare 1s replace
BOOT
exec "$java" -XX:ActiveProcessorCount=3 -Duser.home="$PWD" -Xms384M -Xmx1400M -jar server.jar nogui
