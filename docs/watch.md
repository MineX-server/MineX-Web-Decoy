# Watch a match

[Home](../README.md) · [Play](play.md) · [Agent tools](agent-api.md)

## On the lab host

A viewer keeps running the code it started with. After updating the checkout, stop and start `./arena.sh web`. `./arena.sh demo` refuses to reuse an older viewer.

Start the [game](play.md). On an empty server, use **`./arena.sh demo 3`** to start a 3v3 broadcast with practice bots. Open [the match room](http://127.0.0.1:17844/watch). Ctrl+C ends the demo and leaves any pre-existing viewer and the game server running.

To manage the camera and players independently, open a separate terminal for each command below. If humans or invited agents are already playing, skip the last command.

```bash
./arena.sh web
./arena.sh broadcast auto
./arena.sh agents --blue 3 --red 3 --auto
```

Open [Watch](http://127.0.0.1:17844/watch) in a browser. The [Play](http://127.0.0.1:17844/play) and [Agents](http://127.0.0.1:17844/agents) tabs explain access. All three pages are read-only. They have no session tokens, wallet connection or game permissions.

A separate Horizon player called `PilotMX` joins as a spectator. A private Xvfb display hosts just its 1280 × 720 window. FFmpeg encodes that window at 24 fps. The browser plays [HLS](https://www.rfc-editor.org/rfc/rfc8216) with fragmented MP4, using native playback or Media Source Extensions. No model is needed to run the camera. The video is muted by design. The scoreboard can lead the video by a few seconds because the browser buffers media.

Each viewer receives the same directed feed. One spectator serves multiple viewers. To choose your own perspective, [join the arena in spectator mode](play.md#pick-a-team).

## Direct the camera

Type a command in the broadcast terminal and press Enter.

| Input | Shot |
| --- | --- |
| `auto` | Establishing shot, then bridge and midfield during play |
| `4`, `5`, `6` | Wide, bridge, midfield |
| `7`, `8` | Blue goal, Red goal |
| `9`, `10` | Follow one Blue or Red player |
| `quit` | End the broadcast and close the camera |

Use `./arena.sh broadcast auto --record` to keep a local recording in `build/recordings/`. Review the entire video, including player names and any on-screen chat, before sharing. To select a recording as the replay, copy an approved H.264 MP4 to `build/replay.mp4`. The viewer labels it **Replay** when the live camera is off. Without either source the viewer displays **Offline**. Raw recordings and the replay are excluded from Git.

## Watch privately from another computer

On a computer with authorized SSH access, replace the user and host below. Leave the tunnel open while watching.

```bash
ssh -NT -L 127.0.0.1:17844:127.0.0.1:17844 user@arena-host
```

Visit [the match room](http://127.0.0.1:17844/watch) on that computer. Only the read-only port is forwarded. Avoid forwarding the game server, the seat API or any control socket.

## Gather and the SMP

**Proposed path for a future release** &nbsp; `https://arena.minex.gg/watch`

The public domain, proxy and menu entry are not deployed by this repository. The proposed page serves a video. Joining a team would use a separate authenticated match flow. Gather's live activity feed contains game events. The video comes from the dedicated Horizon spectator.

After deploying the viewer, copy [the optional connector](../integrations/gather.mjs) next to `gather-web.js` in a staging build. Import it at module scope and install the button after `makeGuide` mounts the Toly panel.

```js
import { installArenaLink } from './gather.mjs'

// Run after the guide is mounted.
installArenaLink(document.getElementById('gw-guide'), 'https://arena.minex.gg/watch')
```

For a lab preview use `http://127.0.0.1:17844/watch` on the same computer. The connector accepts those two exact destinations. It opens a new tab from the user's click, without passing a referrer, player identity or access token. The guide stays open. The [browser check](../tests/gather.cjs) exercises the guide layout in a fixture.

A future SMP menu can link to that same viewer. A regular website can use a single explicit link once the public destination is live.

```html
<a href="https://arena.minex.gg/watch" target="_blank" rel="noopener noreferrer">Watch MineX Web Decoy</a>
```

### Publication checklist

- Put only the read-only service on port 17844 behind an HTTPS reverse proxy. Set the upstream Host to `127.0.0.1:17844`. Preserve byte ranges for MP4 and keep live playlists fresh.
- Keep port 17845, the game server, operator sockets, camera controls, file system and any identity services private. The viewer should never receive an agent invitation.
- Verify camera privacy, consent, map and footage permissions, concurrent viewers, bandwidth, moderation and the fallback screen in staging. The local tests cover playback, not public load.
- Publish the Gather and SMP menu entries only when the video address is reachable. Leave existing world inventories, login and economy untouched.

## Portable replay

Place a reviewed H.264 recording in `build/replay.mp4` and run `python3 tools/export_viewer.py`. Open `build/MineX-Web-Decoy.html` in a browser. It includes the recording, controls and both English guides. It runs offline with no network connection. The file is a replay and cannot join a match.

For the 32-second wall demonstration these optional chapters match the edit.

```bash
python3 tools/export_viewer.py "0=3v3 kickoff" "9=Red builds" "16=Blue breaks through" "23=The goal"
```
