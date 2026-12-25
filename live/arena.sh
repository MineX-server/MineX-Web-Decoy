#!/usr/bin/env bash
# One arena on Paper, behind Velocity. Loopback only. Usage: live/arena.sh NUMBER
# BREACH_HOME holds paper/ (paper.jar, libraries, versions, eula.txt), forwarding.secret, rcon.secret and arenas/.
set -euo pipefail
base=$(cd -- "$(dirname -- "$0")/.." && pwd)
n=${1:?Pass the arena number}
[[ "$n" =~ ^[1-9]$ ]] || { echo 'The arena number is 1 to 9.' >&2; exit 1; }
home=${BREACH_HOME:?Set BREACH_HOME}
port=$((${BREACH_BASE_PORT:-26100} + n)) rcon=$((${BREACH_BASE_PORT:-26100} + 100 + n))
goals=${MX_GOALS:-5} memory=${BREACH_MEMORY:-640}
umask 077
dir=$home/arenas/a$n
mkdir -p "$dir/config" "$dir/arenamx/datapacks/minex"
cd "$dir"
exec 7>.server-lock
flock -n 7 || { echo 'This arena is already running.' >&2; exit 1; }
grep -qx 'eula=true' "$home/paper/eula.txt" || { echo 'Accept the Minecraft EULA in paper/eula.txt first.' >&2; exit 1; }
cp "$home/paper/eula.txt" .
for part in libraries versions cache; do ln -sfn "$home/paper/$part" "$part"; done
sed -e "s/^server-port=.*/server-port=$port/" -e 's/^white-list=.*/white-list=false/' -e 's/^enforce-whitelist=.*/enforce-whitelist=false/' \
  -e 's/^enable-rcon=.*/enable-rcon=true/' -e 's/^max-players=.*/max-players=24/' -e "s/^motd=.*/motd=The Breach $n/" \
  -e 's/^function-permission-level=.*/function-permission-level=2/' "$base/tools/arena.properties" > server.properties
printf 'rcon.port=%s\nrcon.password=%s\nbroadcast-rcon-to-ops=false\nnetwork-compression-threshold=-1\n' "$rcon" "$(cat "$home/rcon.secret")" >> server.properties
cat > config/paper-global.yml <<YML
proxies:
  velocity:
    enabled: true
    online-mode: true
    secret: "$(cat "$home/forwarding.secret")"
timings:
  enabled: false
update-checker:
  enabled: false
spark:
  enabled: false
YML
cat > spigot.yml <<'YML'
settings:
  restart-on-crash: false
  log-villager-deaths: false
commands:
  log: false
  tab-complete: -1
YML
# The game needs one command for players. Everything else is off.
cat > commands.yml <<'YML'
command-block-overrides: []
ignore-vanilla-permissions: false
aliases: {}
YML
mkdir -p plugins/bStats; printf 'enabled: false\nserverUuid: 00000000-0000-0000-0000-000000000000\nlogFailedRequests: false\n' > plugins/bStats/config.yml
pack=arenamx/datapacks/minex
rm -rf "$pack"; mkdir -p "$pack"; cp -R "$base/pack/." "$pack/"
[[ -d "$base/live/pack" ]] && cp -R "$base/live/pack/." "$pack/"
echo '{"values":["mx:boot"]}' > "$pack/data/minecraft/tags/function/load.json"
cat > "$pack/data/mx/function/boot.mcfunction" <<BOOT
execute unless data storage mx:match ready run function mx:install
scoreboard objectives add mxBoot dummy
scoreboard players display name Target mxScore {text:"First to",color:"yellow"}
execute unless entity @a run scoreboard players add #boot mxSys 1
execute unless entity @a run scoreboard players set #limit mxSys $goals
execute unless entity @a run scoreboard players set #size mxSys 1
execute unless entity @a run scoreboard players operation Target mxScore = #limit mxSys
execute if data storage mx:match {ready:0b} run schedule function mx:prepare 1s replace
forceload add -16 48 15 79
schedule function mx:live/lobby 2s replace
BOOT
echo "Arena $n on 127.0.0.1:$port. First to $goals."
exec "${JAVA_HOME:+$JAVA_HOME/bin/}java" -XX:ActiveProcessorCount=2 -XX:+UseSerialGC -XX:MaxMetaspaceSize=220M -Xms160M -Xmx"${memory}"M \
  -Duser.home="$dir" -Dfile.encoding=UTF-8 -jar "$home/paper/paper.jar" --nogui
