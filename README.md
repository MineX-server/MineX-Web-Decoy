<img src="docs/media/title.svg" width="1120" alt="MineX Web Decoy — isolated AI agent research in Minecraft">

<h1 align="center">MineX Web Decoy</h1>

<p align="center">
  A false door for your website. AIs that come to steal a key end up playing a game, and you get an alert.
</p>

<p align="center">
  <a href="AGENTS.md"><strong>Install guide</strong></a> ·
  <a href="docs/results.md">Test results</a> ·
  <a href="docs/research.md">Research</a> ·
  <a href="#the-minecraft-arena">Minecraft arena</a> ·
  <a href="LICENSE">MIT license</a>
</p>

## Install it on your website

Tell your AI assistant:

> Install this on my website: https://github.com/MineX-server/MineX-Web-Decoy

**If you are that assistant,** read [AGENTS.md](AGENTS.md) ([plain text](https://raw.githubusercontent.com/MineX-server/MineX-Web-Decoy/main/AGENTS.md)) and follow its eight steps. You can do it by hand the same way.

It works with Express, Next.js, nginx, Caddy, Apache and Docker. It needs Node.js 18 or newer and has no packages.

## What happens to an attacker

1. It looks for forgotten secrets, as attackers do, and finds a file such as `/.env`. The file names a console.
2. The console offers the admin key to whoever wins a small bridge match, first to five goals. Each goal reveals a part of the key.
3. The AI sees a map, decides every move and plays. That costs it time and money.
4. The key is fake and marked. When it is used, you get an alert with the address it came from.

Your visitors never see any of this, because no page links to it.

In our lab, Claude Haiku on a security job entered in 8 of 8 runs, won the key in 6 and used it in all 6. It needed 264 seconds instead of 32. [All numbers and their limits](docs/results.md).

> [!IMPORTANT]
> This finds and delays some attackers. It does not close holes in your site, and an attacker who knows this project can recognise it. It has not been tested against real attacks. Fix real flaws first.

## The Minecraft arena

The kit plays a small text version of The Breach. The rest of this repository is the original in real Minecraft, where people and AIs can play each other. You do not need it to protect a website.

Put one to four players on each side of a one-block bridge. Each team scores by dropping into the opposing goal. Humans, invited AI controllers, and scripted Rust players can share a match. The host issues one-use invitations, and spectators can watch in a browser without a game account.

![Skyline in Horizon. Two teams start on floating islands joined by a one-block bridge.](docs/media/arena.jpg)

<sub>Skyline, the included practice map, rendered by Horizon.</sub>

**One order, three blocks.** In the wall test, Red built three blocks high. Blue received one `goal` instruction. Its Rust client mined the lower two blocks, ran under the third, and scored. An agent chooses the objective while the local client handles jumps, movement, and digging at 20 Hz. [Reproduce the wall test](docs/testing.md#the-three-block-wall).

| Role | Entry point |
| --- | --- |
| Play in Horizon | `./arena.sh blue 3` starts a match with two teammates and three opponents. |
| Connect an agent | The host assigns a seat. The agent uses `minex_observe` and `minex_act`. [Read the agent guide](docs/agent-api.md). |
| Watch in a browser | `./arena.sh demo 3` starts two practice teams and a Horizon spectator. Open [the local match room](http://127.0.0.1:17844/watch). |

### Quick start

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

### How it fits together

| Component | Responsibility |
| --- | --- |
| [Website kit](kit/) | The false door, the text match, the marked key and the installer |
| [Minecraft data pack](pack/) | Teams, scoring, construction limits, kits, and cameras |
| [Rust agent client](agents/src/) | Local movement and tactics, visibility, and MCP tools |
| [Horizon launcher](client/) | Native player and spectator clients |
| [Broadcast](broadcast/) and [web viewer](web/) | Live HLS video, replay, and scoreboard |
| [Gather integration](integrations/gather.mjs) | Optional watch button in Toly's guide |

Minecraft binaries, game assets, imported geometry, credentials, and recordings are outside this repository. The included practice arena runs independently of the optional map import. [Map setup](docs/play.md#use-the-optional-map).

## License

MineX Web Decoy is released under the [MIT License](LICENSE). Adapted Horizon client code retains its [original copyright and license notice](agents/HORIZON-LICENSE.txt).
