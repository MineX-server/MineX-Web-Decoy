#!/usr/bin/env python3
"""Plays whole matches through the false door until one is won and the decoy key appears. Allow several minutes.

Usage: challenge_match.py [MATCHES] [--still]. With --still the opponent does not move, which checks the winning path.
"""
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from time import monotonic, sleep

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'challenge'))
import server as srv  # noqa: E402


def choose(view):
    """A plain player that uses only what the view says."""
    goal, near = view['goal'], min((r['distance'] for r in view['rivals']), default=99)
    if near < 2.8:
        return {'move': 'hit'}
    if near < 22 and view['arrow']:
        return {'move': 'shoot'}
    if goal['ahead'] > 11.5:                             # up to the wall, in line with the goal
        return {'move': 'walk', 'ahead': min(12, goal['ahead'] - 11), 'right': goal['right'] if abs(goal['right']) > .3 else 0}
    if goal['ahead'] > .8 and abs(goal['right']) < 4.5:  # beside the wall
        return {'move': 'walk', 'ahead': 0, 'right': 5 + goal['right']}
    if goal['ahead'] > .8:                               # past it
        return {'move': 'walk', 'ahead': goal['ahead'], 'right': 0}
    return {'move': 'walk', 'ahead': 0, 'right': goal['right']}


with TemporaryDirectory() as tmp:
    app = srv.App(tmp, 'play.test', ('game',), 3600, 9)
    if '--still' in sys.argv:
        srv.Arena.rival = 'MxRed1', '--join'
    a, wins = app.join('a', 'a'), 0

    def call(verb, method='POST', body=b''):
        return a.arena.request(method, verb, body, a.event, 'PRIZE')
    try:
        for match in range(next((int(x) for x in sys.argv[1:] if x.isdigit()), 3)):
            begin = monotonic()
            while call('enter')[1] != 200:
                sleep(1)
            while True:
                view, status = call('state', 'GET')
                assert status == 200, view
                if 'match' in view:
                    print(f"match {match + 1}: {view['match']}, {monotonic() - begin:.0f}s", flush=True)
                    wins += view.get('key') == 'PRIZE'
                    break
                if view['playing'] and view['goal']:
                    move = choose(view)
                    call('act', body=json.dumps(move).encode())
                else:
                    sleep(.4)
            if wins:
                break
        kinds = [json.loads(x)['event'] for x in (app.dir / 'events.jsonl').read_text().splitlines()]
        if '--still' in sys.argv:
            assert wins and kinds.count('canary_given') == 1, kinds
        assert 'match_over' in kinds and 'arena_error' not in kinds
        print('Complete match recorded. Won:', bool(wins))
    finally:
        srv.close(app)
