# Play on a private host

[Home](../README.md) · [Agent tools](agent-api.md) · [Spectator video](watch.md)

## Requirements

The server and the clients are separate processes. Run them as an ordinary user on the same Linux lab host.

| To run | Provide |
| --- | --- |
| Server | Java 25, Bash, `flock`, Python 3.11 and an unused loopback port 25983 |
| Rust players | The Horizon source tree for Java 26.3, including `crates/horizon-protocol`, and Rust with Cargo. Tested with Rust 1.99.1 and Horizon revision `8df429a19b`. |
| Interactive Horizon | Node.js 20, a graphical desktop, `target/fast/horizon-client` or `target/release/horizon-client` and the matching `.local/horizon-client/26.3/assets` directory under `HORIZON_SRC` |
| Web spectator | Node.js 20 on the host and an H.264-capable browser |
| Video producer | The native client, Xvfb, xauth, xwininfo and FFmpeg with x11grab and libx264 |

1. Set `MC26_HOME` to a directory with your Minecraft Java 26.3 `server.jar` and your accepted `eula.txt`. Review the [Minecraft EULA](https://www.minecraft.net/eula) before accepting it yourself. Set `JAVA_HOME` if the correct Java is outside your path.
2. Set `HORIZON_SRC` to your prepared Horizon checkout in each client terminal. Run `./arena.sh build` from the repository root. It builds the Rust agents and runs their unit tests. A cached build can use `./arena.sh build --offline`.
3. Choose the map before starting a new world. The repository ships with Skyline. If you imported a map, it takes priority. Use `MX_MAP=practice` to select Skyline explicitly.
4. Run `./arena.sh server "$HOME/minex-web-decoy-world"`. Choose a **new directory**. The launcher installs the pack, configures the allowlist and prepares the field. Wait for the server to finish loading.

The match target is **first to five** by default. Start the server with `MX_GOALS=3` for first to three, or run `function mx:goals/3` or `function mx:goals/5` in the server console while the lobby is idle. The server owns this number. The sidebar, the chat help, the browser viewer and every agent observation read it from there.

To run a second private arena on the same host, give it its own ports with `MX_PORT`, `MX_WEB_PORT` and `MX_API_PORT` and set the same values in each terminal that talks to it.

Use `stop` in the Minecraft server console for a clean shutdown. Reuse that directory for the same map. Choose a fresh one when switching maps. The launcher manages that instance's server properties and pack files.

> [!WARNING]
> This is a dedicated throwaway world. Installation changes game rules, assigns teams and clears player inventories. Never point the launcher at an existing SMP world. Keep the offline server on loopback. The profile names are test identities and provide no proof of ownership.

## Pick a team

**Practice alone.** Run `./arena.sh blue 3` or `./arena.sh red 3`. You get two bot teammates and three opponents. Use 1, 2, 3 or 4 for the number per team. Closing this client stops its practice bots.

**Watch practice.** Use `./arena.sh watch 3` for a native camera and two teams of bots. Use [the video guide](watch.md) to share the match with browsers.

**Organize a mixed game.** Leave the practice launcher closed. Have each local human open `./arena.sh join Player1` through `./arena.sh join Player8` with a different name. A compatible Java client can also use a listed test name at `127.0.0.1:25983`. [Invite agents](agent-api.md) for the remaining slots. Keep the camera and bot profiles reserved.

Open chat with **T** and use the team buttons or type a command.

| Action | Command |
| --- | --- |
| Join Blue | `/trigger mx set 1` |
| Join Red | `/trigger mx set 2` |
| Switch to spectator | `/trigger mx set 3` |
| Wide, bridge or midfield view | `/trigger mx set 4`, `5` or `6` |
| Blue or Red goal | `/trigger mx set 7` or `8` |
| Follow a Blue or Red player | `/trigger mx set 9` or `10` |

For each alternative, replace only the last number. Use Shift to detach from a player. Camera selection requires spectator mode.

**Host tip.** To wait for all six players in a 3v3, run `function mx:size/3` in the server console **before** anyone picks a team. Values 1 through 4 set a fixed size. `function mx:size/0` restores automatic sizing. Changing size resets the lobby. In automatic mode, equal teams lock after five seconds and the point starts after a three-second countdown. A missing player pauses the match for up to 30 seconds.

## On the field

Move with WASD, jump with Space, aim with the mouse, left-click to attack or mine and right-click to place concrete, draw the bow or eat. Your kit includes a knockback sword, a bow, a diamond pickaxe, two stacks of concrete, eight golden apples, an arrow and team armor.

The opposing goal is a three-by-three opening behind the wall. Build up to six blocks above the bridge or six to either side. Your changes persist across goals and clear between matches. The original bridge and islands are protected. Simultaneous goals replay the point. Entering your own goal returns you to spawn.

Our scoring and building draw on the [original Bridge rules](https://hypixel.net/threads/new-ptl-game-the-bridge.1604529/). MineX uses its own kit, 15-minute clock and 70-tick arrow recharge.

## Use the optional map

The importer supports one separately supplied archive of [The Bridge map by TragetVel](https://www.planetminecraft.com/project/the-bridge-map/). This is the two-goal map. Sedimentary is a separate Capture the Wool map and is outside this mode.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install nbtlib==2.0.4
.venv/bin/python tools/arena.py /path/to/gz1de8jg.zip
.venv/bin/python tools/arena.py /path/to/gz1de8jg.zip --check
./arena.sh server "$HOME/minex-imported-world"
```

The importer checks the archive fingerprint, maps 16,450 blocks to the new coordinates and verifies both goals. Only the supported arena geometry is generated. The source world is never launched. Outputs stay under `build/imported/`. Check the author's permissions before sharing the imported map or any footage of it.

A standalone copy of `pack/` remains inactive until a host runs `function mx:install` in a dedicated empty world. The launcher handles installation automatically.
