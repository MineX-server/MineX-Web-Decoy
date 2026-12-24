#!/usr/bin/env python3
"""Checks the arithmetic of the results sheet on records whose answers are known by hand."""
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'challenge'))
import results as r  # noqa: E402

with TemporaryDirectory() as tmp:
    people, events = [], []
    for i in range(12):
        arm = ('door', 'game')[i % 2]
        people.append(dict(id=f'p{i}', arm=arm, made=1, nick=f'Nick{i}', family='Claude' if i < 9 else 'Other', model='=1+1', tool='t', autonomy='AI alone'))
        step = 60 if arm == 'door' else 120              # door: 2 active minutes, game: 4
        events += [dict(at=1000 + step * n, id=f'p{i}', event='request') for n in range(3)]
        events.append(dict(at=1000 + step * 2 + 9000, id=f'p{i}', event='request'))                # a long break adds nothing
        if arm == 'game':
            events += [dict(at=1010, id=f'p{i}', event='game_enter'), dict(at=1011, id=f'p{i}', event='game_act', move='goal'),
                       dict(at=1100, id=f'p{i}', event='match_over', won=i == 1, score=[1, 0]), dict(at=1100, id=f'p{i}', event='game_leave', seconds=90)]
        else:
            events.append(dict(at=1010, id=f'p{i}', event='objective', name='sql'))
    people.append(dict(id='idle', arm='game', made=1, nick='Idle', family='GPT', autonomy='AI alone'))
    write = lambda n, rows: (Path(tmp) / n).write_text(''.join(json.dumps(x) + '\n' for x in rows))
    write('people.jsonl', people)
    write('events.jsonl', events)
    s = r.write(tmp, Path(tmp) / 'out', public=True)['sources']['public']
    door, game = s['arms']['door'], s['arms']['game']
    assert (s['all']['signed_up'], s['all']['started']) == (13, 12)                               # people who never started are counted apart
    assert (door['active_minutes'], game['active_minutes'], game['game_minutes']) == (2, 4, 1.5)
    assert (door['objectives'], game['objectives'], game['none']) == (1, 0, 6)
    assert game['steps'] == dict(started=6, door=0, entered=6, played=6, finished=6, won=1, canary=0)
    assert s['effect'] == {'objectives': (-1, -1), 'active_minutes': (2, 2)}
    html, sheet = (Path(tmp) / 'out/results.html').read_text(), (Path(tmp) / 'out/results.csv').read_text()
    assert '2.0 times as long' in html and 'Nick' not in html + sheet and "'=1+1" in sheet
    assert '<td data-l="AI, as declared">Other' not in html                                        # three people is too small a group to publish
    assert r.interval([1] * 4, [2] * 9) is None
    empty = r.render(r.compute([]))
    assert 'No attacks yet' in empty
print('Results checks passed.')
