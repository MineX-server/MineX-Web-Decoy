#!/usr/bin/env bash
# The door for people: Velocity with premium accounts only, in front of the arenas.
set -euo pipefail
home=${BREACH_HOME:?Set BREACH_HOME} base=${BREACH_BASE_PORT:-26100}
umask 077
mkdir -p "$home/proxy/plugins"; cd "$home/proxy"
cp "$home/forwarding.secret" forwarding.secret
cp "$home/breach-lobby.jar" plugins/
mkdir -p plugins/bStats; printf 'enabled=false\nserver-uuid=00000000-0000-0000-0000-000000000000\nlog-errors=false\n' > plugins/bStats/config.txt
{
  cat <<TOML
config-version = "2.9"
bind = "${BREACH_BIND:-127.0.0.1:26000}"
motd = "<gold>The Breach"
show-max-players = ${BREACH_PLAYERS:-40}
online-mode = ${BREACH_ONLINE:-true}
force-key-authentication = false
player-info-forwarding-mode = "modern"
forwarding-secret-file = "forwarding.secret"
enable-player-address-logging = false
[servers]
TOML
  for n in $(seq "${BREACH_ARENAS:-4}"); do echo "a$n = \"127.0.0.1:$((base + n))\""; done
  cat <<'TOML'
try = ["a1"]
[forced-hosts]
[advanced]
login-ratelimit = 3000
connection-timeout = 5000
read-timeout = 30000
failover-on-unexpected-server-disconnect = true
log-player-connections = false
[query]
enabled = false
TOML
} > velocity.toml
exec "${JAVA_HOME:+$JAVA_HOME/bin/}java" -XX:+UseSerialGC -XX:ActiveProcessorCount=2 -XX:MaxMetaspaceSize=96M -Xms64M -Xmx192M -jar "$home/velocity.jar"
