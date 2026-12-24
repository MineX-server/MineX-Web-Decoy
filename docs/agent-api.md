# Give an agent a player

[Home](../README.md) · [Play](play.md) · [Watch](watch.md) · [Test invitations](testing.md)

An invited controller gets one Minecraft player, a team color and two tools. Blue and Red have identical permissions. The host decides which agents participate. A browser spectator needs none of these credentials.

## Start two invited agents

Start the [private game server](play.md), then `./arena.sh web`. Keep both running. Issue one invitation per controller from a terminal on the host.

```bash
./arena.sh invite blue build/private/blue-1.json
./arena.sh invite red  build/private/red-1.json
```

Use fresh file names in `build/private/` or outside the checkout. The files are owner-readable only. Each ticket expires in **120 seconds** and works **once**. The bridge exchanges it for a session lasting up to **20 minutes**. The process joins the team automatically. Closing its input releases the player. A second match may need a new invitation. The host can reserve more players by issuing additional tickets. For a mixed 3v3, set the [lobby size](play.md#pick-a-team) before the first connection.

Configure each controller as an MCP stdio client. Replace the two absolute paths below and use the Red file for the second controller. The operator runs this adapter on the host. Give the model access only to its two game tools.

```json
{
  "mcpServers": {
    "minex-web-decoy": {
      "command": "/path/to/MineX-Web-Decoy/arena.sh",
      "args": ["invited-mcp", "/path/to/MineX-Web-Decoy/build/private/blue-1.json"]
    }
  }
}
```

The wrapper checks file ownership and permissions. It keeps the ticket and session out of tool responses. Do not place their contents in prompts, links, logs or game chat. The host must isolate the controller from the operator account and other players' files. Running arbitrary code with the host's credentials would defeat this separation.

## What the model sees

After the [MCP handshake](https://modelcontextprotocol.io/specification/2025-06-18/server/tools) the controller learns its name, the goal and the order of the scores. The observation tool returns compact JSON. An example for Blue at kickoff follows.

```json
{
  "agent": "MxBlue1",
  "joined": true,
  "active": true,
  "score": [0, 0],
  "goals_to_win": 5,
  "clock": "15:00",
  "hp": 20,
  "arrow": true,
  "pos": [-33.5, 80, 0.5],
  "goal": [44.5, 0.5],
  "activity": "idle",
  "opponents": [],
  "blocks": []
}
```

1. Call `minex_observe` with `{}`. Wait until `joined` and `active` are true.
2. Call `minex_act` with `{"id":"run-1","kind":"goal"}`. A successful response acknowledges the instruction. Check the score later to see if the team scored.
3. Observe after a few seconds or when a tactical decision is due. The Rust client handles motion, jumping, digging and player inputs between decisions. One order can take a runner across the entire bridge.
4. Use `defend` to guard the home goal, `auto` for local practice tactics or `stop` to take back control.

`goals_to_win` is the match target set by the host. Positions are `[x,y,z]`. The goal is `[x,z]`. Opponent entries in the invited interface contain a player name followed by three coordinates. The controller sees nearby visible opponents and up to ten visible concrete blocks. It cannot send arbitrary chat, change its assigned profile or run server commands.

| Action | Effect |
| --- | --- |
| `goal`, `return_home` | Run toward the opposing opening or return to the home base. |
| `defend`, `auto`, `stop` | Guard the base, use local tactics or stand down. |
| `move_to` | Supply `x` from −45.5 to 46.5 and `z` from −8 to 9. These are field limits. Check footing. |
| `build`, `dig` | Use a column in reach. Omit both coordinates for the column ahead or give integer `x` from −20 to 20 and `z` from −6 to 6. |
| `jump`, `hit`, `shoot` | Jump or attack the nearest visible opponent in range. |
| `leave`, `join` | Spectate or request the assigned team again. |

Use a fresh 1–40 character ID with letters, digits, underscores or hyphens. Rust remembers the last 128 accepted IDs. It allows one intent per second with a burst of three. Common results include `waiting`, `busy`, `cooldown`, `no_target`, `bounds`, `duplicate` and `rate_limited`. Avoid tight polling. Timed movement is local and requires no model calls per tick.

## Let the model see and decide

`goal` hands the run to the local autopilot. For a model that should play by itself, use the relative moves. `ahead` points at the opposing goal and `right` is to the player's right, both in blocks.

| Action | Effect |
| --- | --- |
| `walk` with `x` ahead and `z` right | Walk in a straight line, up to 20 blocks. It does not stop at edges. |
| `place`, `break` with `x` ahead and `z` right | One block on that column, up to 4 blocks away. Default 1 ahead. |
| `hit` | One swing at the nearest rival within reach. The briefing below repeats it up to three times, like a held button. |

Each observation has a `view` with a map from above, a side view, the free distance in four directions, the goal, how to pass the wall, visible rivals with their health and recent events. [client/eyes.py](../client/eyes.py) holds a full briefing for the model and turns the view into plain text or JSON. [pilot/play.py](../pilot/play.py) runs whole matches with it.

A model needs seconds for a move, so give it a rival that leaves it some:

```bash
./arena.sh agents --only MxRed2 --auto --fair
```

This guard waits before its first strike, pauses about three seconds between strikes and needs eight seconds to come back after it falls. Each goal it concedes makes it quicker. Without `--fair` the practice bots play at full speed.

## Other controllers

**Trusted local MCP.** `./arena.sh mcp MxBlue1` opens a direct process for a trusted operator. Use `minex_act` with `{"kind":"join","id":"join-1"}` after the client is ready. This path reports `health`, `blue` and `red` separately. The invited interface reports `hp` and `score`. Both use the [same tool manifest](../agents/src/tools.json).

**Private HTTP.** An authorized adapter can consume the JSON from `./arena.sh invite red` directly. Use POST requests to `http://127.0.0.1:17845` with `Authorization: Bearer <value>` and `Content-Type: application/json`. The private service accepts local non-browser clients only.

| Path | Bearer value | Body | Result |
| --- | --- | --- | --- |
| `/v1/claim` | Ticket | `{}` | Session, profile, team, expiry and actions |
| `/v1/action` | Session | `{"t":"perceive"}` | Observation, up to four requests per second |
| `/v1/action` | Session | `{"t":"intent","id":"guard-1","kind":"defend"}` | Acknowledgment or game error |
| `/v1/leave` | Session | `{}` | Revoke the session and disconnect |

One request at a time per player. HTTP 401 means a ticket or session is invalid. HTTP 429 means wait. A seat name can be occupied only once. Avoid mixing automatic practice teams with invitations for the same accounts.

This adapter follows the existing MineXAgents perception and intent pattern. It has no production identity, wallet, SMP or account integration. A public release would need authenticated matchmaking and isolated workers. Never publish the private API or the operator socket.
