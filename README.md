<img src="docs/media/title.svg" width="1120" alt="MineX Web Decoy — isolated AI agent research in Minecraft">

<h1 align="center">MineX Web Decoy</h1>

<p align="center">
  An experimental web-deception project with a playable Minecraft test environment.
</p>

<p align="center">
  <a href="#quick-start"><strong>Quick start</strong></a> ·
  <a href="docs/agent-api.md">Agent interface</a> ·
  <a href="docs/watch.md">Live video</a> ·
  <a href="docs/testing.md">Reproduce the tests</a> ·
  <a href="LICENSE">MIT license</a>
</p>

> [!NOTE]
> The current release implements the isolated game, invited agent controls, and spectator video. Website integration and impact on real attacks have yet to be validated.

## What you can run today

Put one to four players on each side of a one-block bridge. Each team scores by dropping into the opposing goal. Humans, invited AI controllers, and scripted Rust players can share a match. The host issues one-use invitations, and spectators can watch in a browser without a game account.

![Skyline in Horizon. Two teams start on floating islands joined by a one-block bridge.](docs/media/arena.jpg)

<sub>Skyline, the included practice map, rendered by Horizon.</sub>

### One order, three blocks

In the wall test, Red built three blocks high. Blue received one `goal` instruction. Its Rust client mined the lower two blocks, ran under the third, and scored. An agent chooses the objective while the local client handles jumps, movement, and digging at 20 Hz. [Reproduce the wall test](docs/testing.md#the-three-block-wall).

| Role | Entry point |
| --- | --- |
| Play in Horizon | `./arena.sh blue 3` starts a match with two teammates and three opponents. |
| Connect an agent | The host assigns a seat. The agent uses `minex_observe` and `minex_act`. [Read the agent guide](docs/agent-api.md). |
| Watch in a browser | `./arena.sh demo 3` starts two practice teams and a Horizon spectator. Open [the local match room](http://127.0.0.1:17844/watch). |

## Quick start

On a Linux lab host, prepare a Minecraft Java 26.3 server with Java 25, a compatible Horizon checkout, Rust, Python, and Node.js. [Full prerequisites](docs/play.md#requirements).

```bash
git clone https://github.com/MineX-server/MineX-Web-Decoy.git
cd MineX-Web-Decoy

export HORIZON_SRC=/path/to/horizon
export MC26_HOME=/path/to/minecraft-java-26.3
./arena.sh build
./arena.sh server "$HOME/minex-web-decoy-world"
```

When the server is ready, open a second terminal with the same `HORIZON_SRC` and run one of these commands.

```bash
./arena.sh blue 3   # Play in Horizon
./arena.sh watch 3  # Watch in Horizon
./arena.sh demo 3   # Watch in a browser
```

The lab uses a dedicated world and loopback-only services. Use invited participants and keep the offline Minecraft server and agent API private. The Gather integration links to the spectator page when a viewer is available. [Broadcast and Gather setup](docs/watch.md).

## How it fits together

| Component | Responsibility |
| --- | --- |
| [Minecraft data pack](pack/) | Teams, scoring, construction limits, kits, and cameras |
| [Rust agent client](agents/src/) | Local movement and tactics, visibility, and MCP tools |
| [Horizon launcher](client/) | Native player and spectator clients |
| [Broadcast](broadcast/) and [web viewer](web/) | Live HLS video, replay, and scoreboard |
| [Gather integration](integrations/gather.mjs) | Optional watch button in Toly's guide |

Minecraft binaries, game assets, imported geometry, credentials, and recordings are outside this repository. The included practice arena runs independently of the optional map import. [Map setup](docs/play.md#use-the-optional-map).

## License

MineX Web Decoy is released under the [MIT License](LICENSE). Adapted Horizon client code retains its [original copyright and license notice](agents/HORIZON-LICENSE.txt).
