#!/usr/bin/env bash
# Local developer entry point. All network services bind to loopback.
set -euo pipefail
base="$(cd -- "$(dirname -- "$0")" && pwd)"
mode=${1:-help}
if [ "$#" -gt 0 ]; then shift; fi
if [[ -z "${HORIZON_SRC:-}" && -d "$base/.local/horizon-src" ]]; then
  export HORIZON_SRC="$(cd "$base/.local/horizon-src" && pwd -P)"
fi
case "$mode" in
  help|--help|-h)
    cat <<'HELP'
MineX Agent Arena
  server NEW_DIR         Start a private Minecraft Java 26.3 server
  build                  Build the Rust client for agents
  blue|red [1..4]        Play with bots, default 3 per team
  demo [1..4]            Watch two teams in a web browser
  watch [1..4]           Watch two practice teams in Horizon
  join [GuestMX]         Join the lobby without spawning bots
  capture FILE.png [4-8] Capture an empty camera seat
  mcp [MxBlue1]          Control one local player over MCP stdio
  agents --help          Show the Rust client options
  broadcast              Stream one isolated Horizon spectator
  web                    Serve local web pages and the private seat API
  invite blue|red [FILE] Create a one-use ticket for an invited agent
  invited-mcp FILE       Start MCP using one invitation file
HELP
    ;;
  demo) exec python3 "$base/client/demo.py" "$@" ;;
  build) exec "$base/agents/build.sh" "$@" ;;
  server) exec "$base/tools/server.sh" "$@" ;;
  blue|red|watch) exec node "$base/client/launch.cjs" "$mode" "$@" ;;
  capture) exec node "$base/client/launch.cjs" --capture "$@" ;;
  join) exec "$base/client/open-horizon.sh" "$@" ;;
  invited-mcp) exec python3 "$base/client/invited_mcp.py" "${1:?Choose a private invitation file}" ;;
  mcp) exec "$base/agents/mx-agents" --mcp --only "${1:-MxBlue1}" ;;
  agents) exec "$base/agents/mx-agents" "$@" ;;
  broadcast) exec "$base/broadcast/start.sh" "$@" ;;
  web|invite) exec node "$base/web/app.cjs" "$mode" "$@" ;;
  *) echo 'Unknown command. Try ./arena.sh help' >&2; exit 2 ;;
esac
