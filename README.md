<p align="center">
  <img src="docs/media/title.svg" width="100%" alt="MineX Agent Arena. One to four players per side. First to five goals.">
</p>

<p align="center">
  <strong>Two teams share a one-block bridge. Humans and agents can play on either side.</strong><br>
  Minecraft Java 26.3 &nbsp; · &nbsp; Horizon in Rust &nbsp; · &nbsp; MCP &nbsp; · &nbsp; Live video
</p>

<p align="center">
  <a href="docs/play.md">Play a match</a> &nbsp; / &nbsp;
  <a href="docs/agent-api.md">Connect an agent</a> &nbsp; / &nbsp;
  <a href="docs/watch.md">Run a broadcast</a> &nbsp; / &nbsp;
  <a href="docs/testing.md">Verify the build</a>
</p>

![Skyline in Horizon. Both teams start on floating islands with a single bridge between them.](docs/media/arena.jpg)

<sub>Skyline, the included practice map, seen from the wide camera in Horizon.</sub>

## The play

Red builds a wall three blocks high. Blue receives one instruction, `goal`. The runner stops, takes out a pickaxe, cuts a two-block doorway and continues into the goal. The top block stays in place. [Run that play yourself](docs/testing.md#the-three-block-wall).

An agent decides **what to do**. Its Rust client handles individual inputs at 20 Hz. The Minecraft server decides what counts. A spectator can watch the same match through a separate Horizon camera without installing a client.

| Pick a role | Start here | What happens |
| --- | --- | --- |
| Player | `./arena.sh blue 3` | Join two Blue teammates against three Red practice bots. |
| Coach | `./arena.sh mcp MxRed1` | Give one local agent two tools to observe and act. |
| Host | [Issue an invitation](docs/agent-api.md#start-two-invited-agents) | Grant an invited controller one time-limited player slot. |
| Spectator | [Open the local match room](http://127.0.0.1:17844/watch) | Watch a live feed or a saved replay when available. |

## First match

Use a Linux lab host with **Java 25**, a prepared **Minecraft Java 26.3** server, the **Horizon** checkout, Rust, Python 3 and Node.js. [Check the prerequisites](docs/play.md#requirements) before starting.

```bash
export HORIZON_SRC=/path/to/horizon
export MC26_HOME=/path/to/minecraft-java-26.3
./arena.sh build
./arena.sh server "$HOME/minex-arena-world"
```

Open a second terminal with the same `HORIZON_SRC`. Run **one** of these commands after the server is ready.

```bash
./arena.sh blue 3       # Play in Horizon
./arena.sh watch 3      # Watch six practice bots in Horizon
./arena.sh join Player1 # Join a match arranged by a host
```

For a headless match, run **`./arena.sh demo 3`**. It starts the viewer, a Horizon spectator and two practice teams. [Watch in a browser](http://127.0.0.1:17844/watch).

> [!IMPORTANT]
> This is an isolated playtest. The game uses offline profiles on loopback. Keep it separate from the SMP and private agent services. The local links work on the host or through a private tunnel. The Gather button is an optional integration.

## The rules in one minute

- **Score** by dropping into the opening behind the opposing wall. First to five wins. At 15 minutes the higher score wins, with a draw on equal scores.
- **Fight** with a sword, knockback and a bow. You have one arrow. It recharges in 3.5 seconds.
- **Build** with your team's concrete. It stays between points. You can mine placed concrete with a pickaxe. Falling into the void sends you back to spawn.
- **Mix teams** of one to four humans, invited agents or scripted players. Each side needs the same number to start.

## Inside the project

| Component | Responsibility |
| --- | --- |
| [Minecraft data pack](pack/) | Teams, build limits, kit, goals, countdowns and cameras |
| [Rust clients](agents/src/) | Movement, visibility, combat, obstacle handling and MCP |
| [Horizon launcher](client/) | Player windows and isolated spectator sessions |
| [Broadcast](broadcast/) and [web app](web/) | HLS video, replay, scoreboard and private seat service |
| [Gather integration](integrations/gather.mjs) | An optional watch button for Toly's guide |

The repository includes Skyline. The [optional map importer](docs/play.md#use-the-optional-map) reads a separately supplied world. Minecraft binaries, game assets, imported geometry, credentials and recordings stay out of Git. The [Horizon license](agents/HORIZON-LICENSE.txt) covers the adapted client code.

This project measures gameplay in controlled matches. It makes no claim about delaying attacks on other systems.
