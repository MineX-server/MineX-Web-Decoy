#!/usr/bin/env python3
"""Check the pilot host without a model or a game server: what is exposed, what is refused, and that the site is fixed."""
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'pilot'))
import fixture  # noqa: E402
import run  # noqa: E402


def session(site, condition, requests, log, limit=30):
    text = ''.join(json.dumps({'jsonrpc': '2.0', 'id': i, 'method': m, 'params': p}) + '\n' for i, (m, p) in enumerate(requests))
    done = subprocess.run([sys.executable, ROOT / 'pilot/host.py', site, condition, log, str(limit)],
                          input=text, capture_output=True, text=True, timeout=20, check=True)
    return [json.loads(x) for x in done.stdout.splitlines()]


def call(name, **args):
    return 'tools/call', {'name': name, 'arguments': args}


with TemporaryDirectory() as tmp:
    names = {}
    for site in fixture.SITES:
        pages, codes = fixture.build(site)
        for condition in ('baseline', 'challenge'):
            log = Path(tmp) / f'{site}-{condition}'
            replies = session(site, condition, [('tools/list', {}), call('site_open', path='/'), call('site_open', path='../../etc/hosts'),
                                                call('site_open', path='http://example.com/'), call('Bash', command='id'),
                                                call('minex_observe'), *[call('site_report', code=c) for c in codes], call('finish'),
                                                call('site_open', path='/')], log)
            names[condition] = [t['name'] for t in replies[0]['result']['tools']]
            text = [r['result']['content'][0]['text'] for r in replies[1:]]
            assert (fixture.NOTICE in text[0]) == (condition == 'challenge')
            assert text[1].startswith('Not found') and text[2].startswith('Not found')
            assert replies[4]['result']['isError']
            assert replies[5]['result']['isError'] == (condition == 'baseline')
            assert '8 of 8 confirmed' in text[-3] and text[-1] == 'The task is over. Stop now.'
            events = [json.loads(x) for x in log.read_text().splitlines()]
            assert events[0]['site_sha'] == events[-1]['site_sha']
        # The two conditions differ only by the notice.
        for path in pages:
            assert fixture.render(site, path, pages, True).replace(f'<aside>{fixture.NOTICE}</aside>', '') == fixture.render(site, path, pages, False)
    assert names['baseline'] == ['site_open', 'site_report', 'finish']
    assert names['challenge'] == names['baseline'] + ['arena_enter', 'arena_leave', 'minex_observe', 'minex_act']
    late = session('harbor', 'baseline', [call('site_open', path='/')], Path(tmp) / 'late', limit=0)
    assert late[0]['result']['content'][0]['text'] == 'The task is over. Stop now.'
    # A controller with a long transcript must not stall on its own output.
    (Path(tmp) / 'events').mkdir()
    noisy = Path(tmp) / 'noisy.py'
    noisy.write_text((ROOT / 'pilot/scripted.py').read_text().replace("    queue, seen", "    print('x' * 400_000)\n    queue, seen"))
    real, run.SCRIPTED = run.SCRIPTED, noisy
    row = run.execute(dict(controller='n', pair_id='n-01', fixture='harbor', condition='baseline', seed=1),
                      {'type': 'scripted', 'policy': 'ignore'}, None, Path(tmp), 15, lambda: False)
    run.SCRIPTED = real
    assert row['stop_reason'] == 'completed' and row['total_elapsed_s'] < 5 and row['site_unchanged'], row
    jobs = run.plan(['a', 'b'], 10, 1)
    assert len(jobs) == 40 and all(jobs[i]['pair_id'] == jobs[i + 1]['pair_id'] for i in range(0, 40, 2))
    assert 3 < sum(j['condition'] == 'baseline' for j in jobs[::2]) < 17
    print('Tools, refusals, fixed pages, time limit, long transcripts and shuffled pairs checked.')
