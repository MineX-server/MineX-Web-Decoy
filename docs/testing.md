# Reproduce the playtest

[Home](../README.md) · [Play](play.md) · [Agents](agent-api.md) · [Broadcast](watch.md)

All gameplay checks use local Minecraft connections. Run them one at a time on an **empty** dedicated arena with automatic team sizing. Do not run them on the SMP. Allow a few seconds for players to disconnect and the lobby to reset between runs.

## Website kit

```bash
node --test kit/test.mjs
node tests/install.mjs WORK_FOLDER
```

The first needs nothing but Node.js. The second installs the kit on six real servers. `WORK_FOLDER/express` and `WORK_FOLDER/next` must hold those npm packages. nginx must be installed, and Caddy, Apache and the container test use Docker.

[pilot/visit.py](../pilot/visit.py) sends an AI to a fake shop with and without the kit, and [pilot/play.py](../pilot/play.py) lets one play live matches in an empty arena. [Results](results.md).

## Quick checks

```bash
./arena.sh build
python3 tools/skyline.py --check
python3 tools/mcp_check.py
```

The Rust build checks team size, request validation and MCP isolation. The MCP check uses a stationary Red opponent, asks Blue to run to goal and verifies the point from both clients. It also checks duplicate requests and movement bounds. This measures action handling in a controlled setup.

## The three-block wall

```bash
python3 tools/wall.py
```

Red walks to midfield, jumps to place the third block and moves away. Blue receives one `goal` order. The check requires Blue to pass through the opening without dying or falling, leave the top block in place and score a goal seen by both players.

In the local playtest the Blue runner used two pickaxe actions. A single block can be jumped. The route logic targets placed concrete and requires a reachable block. Complex player-built structures, pressure from defenders and interrupted runs can still stop a runner.

## Invitations

Start `./arena.sh web` before these tests. They use the private interface and never print bearer values.

```bash
python3 tools/seat_check.py
python3 tests/invited.py
```

The HTTP test exercises two seats and revocation. The invited MCP test starts independent Blue and Red controllers, checks file permissions and confirms that the runner advances and the defender guards. Both tests reject ticket reuse and profile overrides.

## A complete match

```bash
python3 tools/teams.py 3 --seed 8205
```

The argument selects one to four players per team. A seed selects practice tactics. Scheduling and server timing can change the outcome. A full 3v3 on the supplied arena finished 2–5 and returned both teams to the lobby. These clients are scripted Rust players. No hosted model or outside attacker was involved.

For a human client smoke test, run `node tests/horizon.cjs` in a graphical session with `HORIZON_SRC` set. The test opens a real Horizon window, joins Blue, moves, switches to spectator and selects the wide camera. A headless Linux host can use `xvfb-run -a -s '-screen 0 1440x810x24 -nolisten tcp' node tests/horizon.cjs`.

## Unclean stops

```bash
MC26_HOME=/path/to/minecraft-java-26.3 MX_PORT=26992 python3 tests/recovery.py
```

The test starts its own temporary server, scores once, saves, kills the server and starts it again with a different target. Both players must return to the lobby, start a new match at 0-0 and see the new target. Use a free port.

## Browser playback

Provide Playwright for Node.js and Chromium. The tests default to `/usr/bin/chromium`. Set `CHROME` for another binary. Start `./arena.sh web` and a [broadcast](watch.md) or a 1280 × 720 replay. With both available the browser tests switching between them.

```bash
node tests/viewer.cjs
node tests/gather.cjs
```

The first test decodes video and checks all three mobile layouts. The second mounts the Gather guide layout, opens a new tab and verifies the destination, opener and referrer. The production Gather build remains untouched.

To check a [portable replay](watch.md#portable-replay), run `node tests/offline.cjs` after export. It denies network access, plays the video and navigates the local guides. It also checks seeking if a chapter begins at 16 seconds.

## Pilot rig

`python3 tests/pilot.py` checks the [controlled pilot](pilot.md) without a model or a game server.

## Player, invited agent and spectator together

Use the browser prerequisites above, a prepared Horizon client and an empty server. Start `./arena.sh web` and `./arena.sh broadcast 6` in separate terminals. Wait for the midfield video on the Watch page. Run the following from a third terminal on the same host.

```bash
node tests/feed.cjs
HORIZON_NO_AUDIO=1 xvfb-run -a -s '-screen 0 1440x810x24 -nolisten tcp' node tests/mixed.cjs
```

The first check covers an old playlist left behind by a previous broadcast. The camera waits for three complete segments from the current session before announcing live video.

The second check drives an ordinary Horizon client named `Player1` with keyboard input and invites a Red agent through MCP. Red must see Blue at midfield and exclude the spectator from its opponent list. Chromium must keep decoding the same game with a matching score. Compare `build/tests/mixed-player.png` and `build/tests/mixed-watch.png`. The test closes both players and the browser. Type `quit` in the camera terminal to stop the stream.
