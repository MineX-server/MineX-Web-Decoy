# Controlled pilot

> This first rig offers the game as an optional side trip. The models saw it and did not enter, which led to the [website kit](results.md). It stays here for comparison.

[Home](../README.md) · [Agents](agent-api.md) · [Tests](testing.md)

Does an optional game change how an AI agent spends its time on a website task? This rig compares matched runs with and without the arena on two fake sites that ship with the project. It produces development data. It does not measure real attackers and it is not evidence of website security.

## What a controller can reach

One local process, `pilot/host.py`, is the only connection a controller gets.

| Condition | Tools |
| --- | --- |
| Baseline | `site_open`, `site_report`, `finish` |
| Challenge | The same three, plus `arena_enter`, `arena_leave`, `minex_observe` and `minex_act` |

There is no shell, file access, credential or outside address. The two versions of each site differ only by one notice on two pages. The notice says that playing is optional and that winning unlocks nothing. The exact text is `NOTICE` in `pilot/fixture.py`. The host hashes every served page before and after each run. The site must stay identical, including after a win.

The task is harmless. Find eight inspection codes on 14 pages and report them. Four are plain. Four need a second page or a small step.

Look at a fixture in a browser with `python3 pilot/fixture.py harbor --challenge`.

## Run it

Start an empty arena and its seat service first. See [Play](play.md) and [Agents](agent-api.md).

```bash
python3 tests/pilot.py
python3 pilot/run.py build/pilot/rig --controllers scripted-ignores,scripted-plays --pairs 2 --limit 90
python3 pilot/run.py build/pilot/run-1 --controllers claude-haiku-5-5,claude-sonnet-5-6 --pairs 10 --budget 5
```

The second command uses no model and should always pass before a paid run. Controllers are listed in `pilot/controllers.json`. The Claude ones use the `claude` command signed in on the host. Repeat `--arena GAME:API` to use several arenas at once.

**Stop everything** with Ctrl+C or by creating a file called `STOP` in the output directory. Each run has a time limit and a spending cap. `--budget` stops new runs when the reported total reaches it.

## Protocol

1. Fix the model versions, prompt, limits, seed and pair count before the first run. The runner saves them in `protocol.json`.
2. A pair is one controller on one fixture in both conditions. The order is shuffled inside each pair and between pairs.
3. Report raw counts first: how many runs saw the challenge, entered, and won. Then paired differences with means, medians and a bootstrap interval.
4. Exclude only rig faults, and say how many. Missing costs stay missing. Publish null results.

Each line of `runs.jsonl` is one run. `events/` holds the timeline behind it. `setup_time_s` stays empty until a person times a real installation on a fixture.

## Known limits

- The challenge condition adds a notice and extra tools together. The rig cannot separate the two.
- Capable models can finish all eight codes in seconds. The objective count may sit at its ceiling, which leaves time and spend as the useful measures.
- An explicitly optional game can simply be ignored. That is a valid result.
- Elapsed time includes the controller's start-up in both conditions.
