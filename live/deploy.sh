#!/usr/bin/env bash
# Install or update the live service in /opt/minex-breach. Run as root from a checkout with a built agents/mx-agents.
# First time: put paper.jar in PAPER_JAR and velocity.jar in VELOCITY_JAR, and read the Minecraft EULA.
set -euo pipefail
command -v "${JAVA_HOME:+$JAVA_HOME/bin/}javac" >/dev/null || { echo 'Set JAVA_HOME to a JDK 25 first.' >&2; exit 1; }
base=$(cd -- "$(dirname -- "$0")/.." && pwd) root=/opt/minex-breach
id breach >/dev/null 2>&1 || useradd --system --home-dir $root/home --no-create-home --shell /usr/sbin/nologin breach
install -d -m 755 $root $root/app $root/app/agents $root/app/web $root/app/tools
install -d -m 700 -o breach -g breach $root/home $root/home/arenas $root/home/data $root/home/paper $root/app/agents/.seats
[[ -f $root/home/paper/paper.jar ]] || install -m 644 -o breach -g breach "${PAPER_JAR:?}" $root/home/paper/paper.jar
[[ -f $root/home/velocity.jar ]] || install -m 644 -o breach -g breach "${VELOCITY_JAR:?}" $root/home/velocity.jar
if [[ ! -f $root/home/paper/eula.txt ]]; then
  [[ "${ACCEPT_EULA:-}" == yes ]] || { echo 'Read https://aka.ms/MinecraftEULA and run again with ACCEPT_EULA=yes.' >&2; exit 1; }
  echo eula=true | install -m 644 -o breach -g breach /dev/stdin $root/home/paper/eula.txt
fi
for s in forwarding rcon; do
  [[ -f $root/home/$s.secret ]] || head -c 32 /dev/urandom | base64 | tr -d '/+=\n' | install -m 600 -o breach -g breach /dev/stdin $root/home/$s.secret
done
[[ -f $root/breach.env ]] || install -m 644 "$base/live/breach.env" $root/breach.env
rm -rf $root/app/live $root/app/pack
cp -R "$base/live" "$base/pack" $root/app/
cp "$base/web/seats.cjs" $root/app/web/
cp "$base/tools/arena.properties" $root/app/tools/
install -m 755 "$base/agents/mx-agents" $root/app/agents/mx-agents
"$base/live/velocity/build.sh" $root/home/velocity.jar /tmp/breach-lobby.$$.jar
install -m 644 -o breach -g breach /tmp/breach-lobby.$$.jar $root/home/breach-lobby.jar; rm /tmp/breach-lobby.$$.jar
if [[ ! -d $root/home/paper/libraries ]]; then
  # Paper downloads the game once, before the service loses its way out.
  (cd $root/home/paper && runuser -u breach -- "${JAVA_HOME:?}/bin/java" -Dpaperclip.patchonly=true -jar paper.jar)
fi
chown -R root:root $root/app; chown -R breach:breach $root/app/agents/.seats
cp "$base"/live/breach-*.service /etc/systemd/system/
systemctl daemon-reload
echo 'Ready. Start with: systemctl enable --now breach-director breach-proxy'
