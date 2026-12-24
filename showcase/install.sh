#!/bin/bash
# Put the "hack this site" page on a small Debian machine of its own. Run it again to update: the names, keys and numbers stay.
#   sudo showcase/install.sh hack.example.com     with a name that already points here, HTTPS included
#   sudo showcase/install.sh                      only the address of the machine, without HTTPS
set -euo pipefail
cd "$(dirname "$0")/.."
SITE=${1:-:80} APP=/opt/hack-this-site
URL=; [ "$SITE" = :80 ] || URL=https://$SITE
[ "$(id -u)" = 0 ] || { echo 'run it with sudo'; exit 1; }
[[ $SITE =~ ^(:80|[a-z0-9.-]+\.[a-z]{2,})$ ]] || { echo "not a site name: $SITE"; exit 1; }
if [ -s /etc/caddy/Caddyfile ] && [ ! -d $APP ] && [ -d /var/www ] && ls -A /var/www 2>/dev/null | grep -qv '^html$'; then
  echo 'this machine already serves a website. Use an empty one: this site asks to be attacked'; exit 1
fi
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq --no-install-recommends ca-certificates curl gnupg >/dev/null
# Debian's Caddy is years old. A site that asks to be attacked takes the current one, from the makers' own source.
if [ ! -s /etc/apt/sources.list.d/caddy-stable.list ]; then
  curl -fsS https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  echo 'deb [signed-by=/usr/share/keyrings/caddy-stable-archive-keyring.gpg] https://dl.cloudsmith.io/public/caddy/stable/deb/debian any-version main' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -qq
fi
apt-get install -y -qq --no-install-recommends -o Dpkg::Options::=--force-confold nodejs caddy nftables unattended-upgrades >/dev/null
id hack >/dev/null 2>&1 || useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin hack

# The code belongs to root. The service can only write its own numbers and log.
install -d -m 755 $APP
[ -f $APP/breach/config.json ] || { node kit/cli.mjs init $APP >/dev/null; sed -i 's/"trustProxy": false/"trustProxy": true/' $APP/breach/config.json; }
cp kit/decoy.mjs kit/game.mjs kit/cli.mjs $APP/breach/
cp showcase/server.mjs $APP/ && rm -rf $APP/public && cp -r showcase/public $APP/public
install -d -o hack -g hack -m 700 $APP/data $APP/breach/data
chown root:hack $APP/breach $APP/breach/config.json && chmod 750 $APP/breach && chmod 640 $APP/breach/config.json
chown -R hack:hack $APP/data $APP/breach/data

cat > /etc/systemd/system/hack-this-site.service <<U
[Unit]
Description=Hack this site: public challenge page with the decoy
After=network-online.target
Wants=network-online.target
[Service]
User=hack
Environment=PORT=8790 DATA=$APP/data KIT=$APP/breach SITE=$URL
ExecStart=/usr/bin/node --max-old-space-size=160 $APP/server.mjs
Restart=always
RestartSec=3
MemoryMax=260M
TasksMax=60
CapabilityBoundingSet=
NoNewPrivileges=yes
PrivateTmp=yes
PrivateDevices=yes
ProtectSystem=strict
ProtectHome=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
RestrictSUIDSGID=yes
RestrictNamespaces=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
ReadWritePaths=$APP/data $APP/breach/data
[Install]
WantedBy=multi-user.target
U

# If somebody does take over the page, they must not reach the cloud's own service, which hands out access tokens, or the
# private network. Name lookups stay open. The rules live in their own table and touch nothing else.
cat > /etc/hack-this-site.nft <<U
table inet hack_this_site
delete table inet hack_this_site
table inet hack_this_site {
  chain out {
    type filter hook output priority 0; policy accept;
    meta skuid { "hack", "caddy" } udp dport 53 accept
    meta skuid { "hack", "caddy" } tcp dport 53 accept
    meta skuid { "hack", "caddy" } ip daddr { 169.254.0.0/16, 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16 } ct state new reject
    meta skuid "hack" tcp dport != 443 ct state new oifname != "lo" reject
  }
}
U
cat > /etc/systemd/system/hack-this-site-wall.service <<U
[Unit]
Description=Hack this site: what the page may not reach
Before=hack-this-site.service
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/sbin/nft -f /etc/hack-this-site.nft
ExecStop=/usr/sbin/nft delete table inet hack_this_site
[Install]
WantedBy=multi-user.target
U

[ -f /etc/caddy/Caddyfile.before ] || cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before
cat > /etc/caddy/Caddyfile <<U
{
	servers {
		timeouts {
			read_body 10s
			read_header 6s
			idle 60s
		}
		max_header_size 8KB
	}
}
$SITE {
	request_body {
		max_size 16KB
	}
	reverse_proxy 127.0.0.1:8790
	header -Server
}
U
# Whoever types the plain address ends up at the name.
[ "$SITE" = :80 ] || printf 'http:// {\n\tredir https://%s{uri} 302\n}\n' "$SITE" >> /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || { caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile; exit 1; }
if [ -d /run/systemd/system ]; then
  systemctl daemon-reload
  systemctl enable -q hack-this-site-wall hack-this-site caddy
  systemctl restart hack-this-site-wall hack-this-site
  systemctl reload-or-restart caddy
  sleep 2
  curl -fsS -o /dev/null http://127.0.0.1:8790/now.json 2>/dev/null || node -e "fetch('http://127.0.0.1:8790/now.json').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" || { journalctl -u hack-this-site -n 20 --no-pager; exit 1; }
  echo "Running. Site: $SITE"
fi
