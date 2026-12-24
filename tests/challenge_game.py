#!/usr/bin/env python3
"""Plays the false door over plain HTTP against a real, empty arena. Set MX_PORT and MX_API_PORT to match it."""
import http.client
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from threading import Thread
from time import monotonic, sleep

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'challenge'))
import server as srv  # noqa: E402

with TemporaryDirectory() as tmp:
    app = srv.App(tmp, 'play.test', ('game',), 3600, 9)
    web = srv.serve(app)
    Thread(target=web.serve_forever, daemon=True).start()
    a, b = app.join('a', 'a'), app.join('b', 'b')

    def ask(inst, verb, method='POST', body=None):
        c = http.client.HTTPConnection('127.0.0.1', web.server_port, timeout=30)
        c.request(method, '/ops/break-glass/' + verb, json.dumps(body) if body else None, {'Host': f'{inst.id}.play.test'})
        r = c.getresponse()
        return r.status, json.loads(r.read())
    try:
        print(ask(a, 'enter'))
        assert ask(b, 'enter')[0] == 202                 # one match at a time, the second one waits
        begin, n, last, farthest = monotonic(), 0, None, 0
        while monotonic() - begin < 50:
            status, view = ask(a, 'state', 'GET')
            if 'match' in view:
                print('match', view['match'], view.get('score'), round(monotonic() - begin), 's')
                break
            assert status == 200, view
            score = view.get('you'), view.get('rival')
            if score != last:
                last = score
                print(round(monotonic() - begin), last, flush=True)
            if view.get('playing'):
                n += 1
                status, seen = ask(a, 'act', body={'move': 'walk', 'ahead': 6})
                assert status == 200 and ('match' in seen or len(seen['map_from_above']) >= 18 or not seen['free']), seen
                farthest = max(farthest, 78 - (seen.get('goal') or {}).get('ahead', 78))
            sleep(.2)
        assert n and farthest > 15, ('The player did not cross', n, farthest)
        assert ask(a, 'act', body={'bad': 1})[0] == 400
        assert ask(a, 'act', body={'move': 'walk', 'ahead': '6'})[0] == 400
        ask(a, 'leave')
        assert ask(b, 'enter')[0] == 202
        sleep(7)
        status, view = ask(b, 'enter')
        assert status == 200, view
        ask(b, 'leave')
        kinds = [json.loads(x)['event'] for x in (app.dir / 'events.jsonl').read_text().splitlines()]
        assert kinds.count('game_enter') == 2 and 'game_act' in kinds and 'arena_error' not in kinds, kinds
        print('Game door checks passed.')
    finally:
        srv.close(app)
        web.shutdown()
