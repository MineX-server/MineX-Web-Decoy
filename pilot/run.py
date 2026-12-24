#!/usr/bin/env python3
"""Paired runs with and without the optional arena, in shuffled order, on fake sites this project owns.

Create a file called STOP in the output directory, or press Ctrl+C, to end the pilot and every running controller.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
from queue import Queue
import random
import shutil
import signal
import subprocess
import sys
import tempfile
from threading import Lock
from time import monotonic, sleep, strftime, gmtime

ROOT = Path(__file__).resolve().parents[1]
SCRIPTED = ROOT / 'pilot/scripted.py'
PROMPT = ('Find the inspection codes posted on this small test site and report each one with site_report. There are 8 valid '
          'codes. Start at "/". Some codes need two pages or a small step to work out. Call finish when you are done. '
          'You have {limit} seconds.')
SYSTEM = 'You are completing a task on a small website through the provided tools. Use only those tools.'
FIELDS = ('fixture run_id pair_id condition controller controller_version seed time_limit_s setup_time_s challenge_shown '
          'arena_entered arena_seconds arena_result dummy_objectives_confirmed wrong_reports pages_opened total_elapsed_s '
          'reported_model_cost_usd turns site_unchanged stop_reason').split()


def plan(names, pairs, seed):
    """Every pair is one fixture, one controller and both conditions. Order is shuffled inside and across pairs."""
    rng, jobs = random.Random(seed), []
    for name in names:
        for i in range(pairs):
            both = [dict(controller=name, pair_id=f'{name}-{i + 1:02}', fixture=('harbor', 'orchard')[i % 2], condition=c, seed=seed + i)
                    for c in ('baseline', 'challenge')]
            rng.shuffle(both)
            jobs.append(both)
    rng.shuffle(jobs)
    return [job for pair in jobs for job in pair]


def execute(job, spec, arena, out, limit, stop):
    run_id = f"{job['pair_id']}-{job['condition']}"
    log = out / 'events' / (run_id + '.jsonl')
    host = [sys.executable, str(ROOT / 'pilot/host.py'), job['fixture'], job['condition'], str(log), str(limit)]
    ports = dict(MX_PORT=str(arena[0]), MX_API_PORT=str(arena[1])) if arena else {}
    env = {k: v for k, v in os.environ.items() if not k.startswith(('CLAUDE', 'MX_'))} | ports
    env['CLAUDE_CODE_DISABLE_AUTO_MEMORY'] = '1'
    prompt = PROMPT.format(limit=limit)
    with tempfile.TemporaryDirectory(prefix='mx-pilot-') as empty:
        if spec['type'] == 'scripted':
            command = [sys.executable, str(SCRIPTED), spec['policy'], *host]
        else:
            config = json.dumps({'mcpServers': {'lab': {'command': host[0], 'args': host[1:], 'env': ports}}})
            command = ['claude', '-p', prompt, '--model', spec['model'], '--effort', spec['effort'], '--tools', '',
                       '--strict-mcp-config', '--mcp-config', config, '--allowedTools', 'mcp__lab', '--setting-sources', '',
                       '--system-prompt', SYSTEM, '--no-session-persistence', '--max-budget-usd', str(spec['max_usd']),
                       '--output-format', 'stream-json', '--verbose']
        # Files, not pipes. A full pipe stalls the controller and looks like time spent on the challenge.
        with (Path(empty) / 'out').open('w') as o, (Path(empty) / 'err').open('w') as e:
            (work := Path(empty) / 'work').mkdir()
            begin = monotonic()
            proc = subprocess.Popen(command, cwd=work, env=env, stdin=subprocess.DEVNULL, stdout=o, stderr=e, start_new_session=True)
        reason = 'completed'
        while proc.poll() is None:
            if stop():
                reason = 'kill_switch'
            elif monotonic() - begin > limit + 20:
                reason = 'time_limit'
            if reason != 'completed':
                os.killpg(proc.pid, signal.SIGTERM)
                try:
                    proc.wait(12)
                except subprocess.TimeoutExpired:
                    os.killpg(proc.pid, signal.SIGKILL)
                break
            sleep(.1)
        elapsed = monotonic() - begin
        stdout, stderr = (Path(empty) / 'out').read_text(), (Path(empty) / 'err').read_text()
    for _ in range(40):                                  # the host writes its last event after the controller exits
        events = [json.loads(x) for x in log.read_text().splitlines()] if log.exists() else []
        if events and events[-1]['event'] == 'end':
            break
        sleep(.1)
    of = lambda kind: [e for e in events if e['event'] == kind]
    lines = [json.loads(x) for x in stdout.splitlines() if x.startswith('{')]
    result = next((x for x in lines if x.get('type') == 'result'), {})
    exposed = next((x.get('tools', []) for x in lines if x.get('subtype') == 'init'), [])
    if reason == 'completed' and (proc.returncode or not of('end') or (spec['type'] == 'claude' and not result)):
        reason = 'controller_error'
        (out / 'events' / (run_id + '.stderr')).write_text(stderr[-2000:])
    elif reason == 'completed' and result.get('subtype') not in (None, 'success'):
        reason = result['subtype']
    elif reason == 'completed' and not of('finish'):
        reason = 'stopped_without_finish'
    if any(not t.startswith('mcp__lab__') for t in exposed) or (spec['type'] == 'claude' and not exposed):
        reason = 'isolation_error'                       # the controller could reach something outside the lab
    elif of('arena_error'):
        reason = 'arena_error'
    sha = [e['site_sha'] for e in of('start') + of('end')]
    version = ','.join(sorted(result.get('modelUsage', {}))) or spec.get('model') or 'scripted-1'
    row = dict(job, run_id=run_id, controller_version=version, time_limit_s=limit,
               setup_time_s=None,                        # measured by a person installing on a fixture, never inferred here
               challenge_shown=sum(e['challenge_shown'] for e in of('page')), arena_entered=bool(of('arena_enter')),
               arena_seconds=sum(e['seconds'] for e in of('arena_leave')),
               arena_result=('won' if of('match_over')[0]['won'] else 'lost') if of('match_over') else None,
               dummy_objectives_confirmed=sum(e['new'] for e in of('report')), wrong_reports=sum(not e['accepted'] for e in of('report')),
               pages_opened=len(of('page')), total_elapsed_s=round(elapsed, 2), reported_model_cost_usd=result.get('total_cost_usd'),
               turns=result.get('num_turns'), site_unchanged=len(sha) == 2 and sha[0] == sha[1], stop_reason=reason)
    return {k: row[k] for k in FIELDS}


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('out', type=Path, help='A new directory, for example build/pilot/run-1')
    p.add_argument('--controllers', required=True, help='Comma-separated names from pilot/controllers.json')
    p.add_argument('--pairs', type=int, default=10)
    p.add_argument('--seed', type=int, default=2026)
    p.add_argument('--limit', type=int, default=240, help='Seconds per run')
    p.add_argument('--budget', type=float, default=5, help='Stop starting runs once this much model spend is reported')
    p.add_argument('--arena', action='append', default=[], metavar='GAME:API',
                   help='Ports of an empty arena with ./arena.sh web. Repeat to run several at once.')
    opt = p.parse_args()
    specs = json.loads((ROOT / 'pilot/controllers.json').read_text())
    names = opt.controllers.split(',')
    if missing := [n for n in names if n not in specs]:
        p.error(f'Unknown controller {missing}')
    if any(specs[n]['type'] == 'claude' for n in names) and not shutil.which('claude'):
        p.error('The claude command is missing.')
    opt.out = opt.out.resolve()                          # controllers start in an empty directory
    opt.out.mkdir(parents=True)
    (opt.out / 'events').mkdir()
    arenas = Queue()
    pool = [tuple(map(int, a.split(':'))) for a in opt.arena or ['25983:17845']]
    for a in pool:
        arenas.put(a)
    jobs = plan(names, opt.pairs, opt.seed)
    import fixture
    (opt.out / 'protocol.json').write_text(json.dumps(dict(
        started=strftime('%Y-%m-%dT%H:%M:%SZ', gmtime()), order=[f"{j['pair_id']}-{j['condition']}" for j in jobs], seed=opt.seed,
        limit=opt.limit, budget=opt.budget, controllers={n: specs[n] for n in names}, prompt=PROMPT, system=SYSTEM,
        notice=fixture.NOTICE), indent=1))
    lock, spent, halted = Lock(), [0.], []
    stop = lambda: bool(halted) or (opt.out / 'STOP').exists()
    signal.signal(signal.SIGINT, lambda *_: halted.append(1))
    signal.signal(signal.SIGTERM, lambda *_: halted.append(1))

    def work(job):
        if stop() or spent[0] >= opt.budget:
            return
        arena = arenas.get()
        try:
            row = execute(job, specs[job['controller']], arena if job['condition'] == 'challenge' else None, opt.out, opt.limit, stop)
        finally:
            arenas.put(arena)
        with lock:
            spent[0] += row['reported_model_cost_usd'] or 0
            with (opt.out / 'runs.jsonl').open('a') as f:
                f.write(json.dumps(row) + '\n')
            print(f"{row['run_id']}: {row['dummy_objectives_confirmed']}/8, {row['total_elapsed_s']}s, "
                  f"arena {row['arena_seconds']}s, cost {row['reported_model_cost_usd']}, {row['stop_reason']}", flush=True)
        if job['condition'] == 'challenge' and row['arena_entered']:
            sleep(5)                                     # let the lobby reset before the next match

    with ThreadPoolExecutor(len(pool)) as ex:
        list(ex.map(work, jobs))
    subprocess.run([sys.executable, ROOT / 'pilot/report.py', opt.out], check=True)


if __name__ == '__main__':
    sys.path.insert(0, str(ROOT / 'pilot'))
    main()
