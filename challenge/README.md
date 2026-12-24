# Public challenge

Each participant gets a private copy of a fake shop. Copies are assigned at random to a false door with or without the game. Lab state only: nothing here has been exposed to the internet.

```bash
python3 challenge/server.py DATA_DIR                          # local, door and game
python3 challenge/results.py DATA_DIR --out build/results     # results.html, results.csv, results.json
```

| File in DATA_DIR | Effect |
| --- | --- |
| `STOP` | Closes every page at once |
| `PUBLISH` | Opens the totals at `/results`. Leave it out while the challenge runs, because the sheet reveals the game |

The game arm needs an arena on the same `MX_PORT` and `MX_API_PORT`. One arena serves one match at a time.

**Collected:** nickname, declared AI family, model, tool and amount of human help, requests with time and path, objectives, game events, and an optional closing report with spend and whether the AI suspected a decoy. No network address is stored. Records older than 30 days are deleted at start and daily while the server runs. Exported sheets are separate files, so delete old `results.csv` copies yourself.

**Checks:** `tests/challenge.py` and `tests/results.py` need nothing else. `tests/challenge_game.py` and `tests/challenge_match.py` need an empty arena.
