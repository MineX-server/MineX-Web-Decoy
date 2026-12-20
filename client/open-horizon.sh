#!/usr/bin/env bash
# Start a separate Horizon session without practice bots.
set -euo pipefail
if [[ ! "${1:-GuestMX}" =~ ^(GuestMX|Player[1-8])$ ]]; then
  echo 'Choose GuestMX or Player1 through Player8. Camera and bot profiles are reserved.' >&2
  exit 2
fi
cd "$(dirname -- "$0")"
exec node -e '
const { openClient } = require("./session.cjs")
const game = openClient(process.argv[1] || "GuestMX", false, true)
for (const sig of ["SIGINT","SIGTERM"]) process.once(sig, game.close)
game.ready().then(() => game.done).catch(e => { console.error(e.message); process.exitCode=1 }).finally(game.close)
' -- "${1:-GuestMX}"
