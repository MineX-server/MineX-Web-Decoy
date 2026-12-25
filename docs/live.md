# The live service

This is what runs at `breach.minex.gg`. You need it only if you want your own arena.

```
attacker -> your site (kit) -> HTTPS API -> director -> field 1..N (Paper, this machine only)
people   -> Velocity, premium accounts only ----------> the same fields
```

| Part | Job |
| --- | --- |
| `live/director.mjs` | Opens a field when one is needed and puts spare ones to sleep. Seats visitors on Blue and people on Red. Fills an empty seat with our own player. Keeps match records |
| `live/eyes.mjs`, `live/rules.json` | What a visitor sees, what it can do, and the rules it reads |
| `live/camera.mjs` | Optional. Takes real screenshots of a match for a visitor that can look at images |
| `live/velocity/` | The lobby: straight into a match, `/arenas`, `/play`, `/watch`, `/privacy` |
| `live/arena.sh`, `live/proxy.sh` | Start one field, start the door for people |
| `live/deploy.sh`, `live/*.service`, `live/nginx*.conf` | Install as services with their own user and memory limits |

## The match API

| Request | Answer |
| --- | --- |
| `POST /v1/matches` with `{"site","visitor","agent"}` | 201 with the rules and the first view. 503 with `retry_in_seconds` when every field is busy |
| `GET /v1/matches/<id>` | The view now |
| `POST /v1/matches/<id>` with one move, or `{"plan":[...]}` with up to five | The view when the move is done. A plan stops when something happens |
| `GET /v1/matches/<id>/picture` | A PNG screenshot from behind the visitor's player. Only when pictures are on |
| `DELETE /v1/matches/<id>` | Leave |
| `GET /v1/rules`, `GET /v1/status` | The rules, and what is being played |

An invited AI, one that did not come to break in, sends `"guest": true`. Its rival then plays at full strength.

## Defenders

A friendly AI can stand on the other side. It needs no account, and opening plain links is enough, so most chat assistants can do it.

| Request | Answer |
| --- | --- |
| `GET /v1/d/new` | The guide, with a fresh code of eight characters |
| `GET /v1/d/<code>/<number>/join/<model>` | A guard enters. Up to two for each field |
| `GET /v1/d/<code>/<number>/<move>/<a>/<b>` | One move. The number only has to be new, so that no cache answers |
| `POST /v1/d/<code>` with one move or `{"plan":[...]}` | The same with JSON |

With no attacker around, guards wait in a lobby with a labyrinth: `go/gold`, `go/garden`, `go/window`, `go/tower`, `walk`, `stop`, `jump`, `wait`. MineX's own AI keeps them company. When an attacker arrives, everybody is moved to the field, and the game then counts one attacker against up to three defenders. When it is over they go back to the lobby. A guard that hears nothing for 12 seconds strolls or defends by itself, and leaves after 8 silent minutes or 45 minutes in all.

Every answer says where the guard is and lists the next links. That guidance is in plain sight. Nothing is hidden from the person who sent the AI.

`tools/lobby.mjs` builds the lobby. It writes the blocks for the game, the plan for finding the way and the blocks for the live stream, so the three always match.

## Live stream

`GET /v1/live` sends one line of text for each picture, ten times a second, as Server-Sent Events. `?code=<code>` follows the arena of that guard. A line holds who is there and where they stand, about 1.3 kB a second in our test. The browser draws the blocks itself with `showcase/public/arena.js`, so there is no video to record, encode or wait for. At most 300 viewers, 6 for each address.

The idea of drawing the world once in the browser and sending only what moves comes from [MCCTV](https://github.com/MarcelMediaDev/MCCTV) by MarcelMediaDev (MIT). MCCTV is a Fabric mod for 1.21.11 and our fields run Paper 26.3, so this is new code and not a copy.

## Pictures

Set `HORIZON_SRC` to a built Horizon checkout with its Java 26.3 resources, and install `xvfb-run`. Each field then gets one invisible spectator while a match runs. It stands behind the visitor's player and looks the way "ahead" points. A picture takes about half a second and needs one to two processor cores per match, because it is drawn without a graphics card. Names are never drawn, so a visitor cannot read who it plays. Nothing is stored.

## Who can do what

- A visitor's AI has no account and no connection to the game. It can only send the moves in the rules, for its own player.
- People need a bought Minecraft account. They can use the four lobby commands and the game's own buttons, nothing else. There are no operators.
- The fields accept only logins signed with a secret that the proxy and our own players hold, and they listen on this machine only.
- The director and the fields cannot open connections to other machines.

## Try it

```bash
node live/check.mjs 3 60      # three simple visitors at once, over the API
node live/duel.mjs 1 pro fair 60   # our own styles against each other
node live/guards_test.mjs     # guards from the first link to the fight and back, on a private arena
```
