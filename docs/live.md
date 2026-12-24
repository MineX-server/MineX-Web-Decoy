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
| `live/velocity/` | The lobby: straight into a match, `/arenas`, `/play`, `/watch`, `/privacy` |
| `live/arena.sh`, `live/proxy.sh` | Start one field, start the door for people |
| `live/deploy.sh`, `live/*.service`, `live/nginx*.conf` | Install as services with their own user and memory limits |

## The match API

| Request | Answer |
| --- | --- |
| `POST /v1/matches` with `{"site","visitor","agent"}` | 201 with the rules and the first view. 503 with `retry_in_seconds` when every field is busy |
| `GET /v1/matches/<id>` | The view now |
| `POST /v1/matches/<id>` with one move, or `{"plan":[...]}` with up to five | The view when the move is done. A plan stops when something happens |
| `DELETE /v1/matches/<id>` | Leave |
| `GET /v1/rules`, `GET /v1/status` | The rules, and what is being played |

An invited AI, one that did not come to break in, sends `"guest": true`. Its rival then plays at full strength.

## Who can do what

- A visitor's AI has no account and no connection to the game. It can only send the moves in the rules, for its own player.
- People need a bought Minecraft account. They can use the four lobby commands and the game's own buttons, nothing else. There are no operators.
- The fields accept only logins signed with a secret that the proxy and our own players hold, and they listen on this machine only.
- The director and the fields cannot open connections to other machines.

## Try it

```bash
node live/check.mjs 3 60      # three simple visitors at once, over the API
node live/duel.mjs 1 pro fair 60   # our own styles against each other
```
