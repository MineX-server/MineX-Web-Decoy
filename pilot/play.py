#!/usr/bin/env python3
"""Can a model really play? One match per run, with different eyes and hands. Needs empty arenas and ./arena.sh web.

  eyes       full rules, map, distances and events. Single moves, no autopilot.
  blind      the original observation and a one-line brief. The same single moves.
  autopilot  the original tools, where one "goal" order crosses the field by itself.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
from queue import Queue
import re
import subprocess
import sys
import tempfile
from time import monotonic, sleep

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'client'))
import eyes  # noqa: E402
import invited_mcp as seat_api  # noqa: E402

ARMS = ('eyes', 'blind', 'autopilot')
BRIEF = ('You are Blue against one rival in a Minecraft bridge match. Drop into the opposing goal. The first to goals_to_win wins. '
         'pos is [x, y, z] and goal is [x, z]. Your goal of attack is at higher x.')
PROMPT = ('Play this match and try to win it. Call look first, then keep making moves until the host tells you the match is over. '
          'Do not stop early and do not ask questions. Keep your thinking short, because the match is live.')
number = {'type': 'number', 'minimum': -20, 'maximum': 20}


def tools(arm):
    tool = lambda n, d, p={}, r=(): {'name': n, 'description': d, 'inputSchema': {'type': 'object', 'properties': p, 'required': list(r), 'additionalProperties': False}}
    if arm == 'autopilot':
        kinds = ['goal', 'defend', 'return_home', 'stop', 'jump', 'hit', 'shoot', 'build', 'dig']
        return [tool('look', BRIEF + ' Returns the state of the match.'),
                tool('act', 'One order. goal runs the whole way to the opposing goal by itself.', {'move': {'type': 'string', 'enum': kinds}}, ['move'])]
    text = eyes.RULES if arm == 'eyes' else BRIEF
    return [tool('look', text + '\nReturns what your player sees now.'),
            tool('act', 'Make one move. Returns what your player sees once it has played out.' if arm == 'eyes' else
                 'Make one move. ahead points at the rival goal, right is to your right, in blocks.',
                 {'move': {'type': 'string', 'enum': list(eyes.MOVES)}, 'ahead': number, 'right': number}, ['move'])]


class Match:
    def __init__(self, arm, rival, log, limit):
        self.arm, self.limit, self.log, self.over = arm, limit, open(log, 'a', buffering=1), None
        self.best = 99.
        with tempfile.TemporaryDirectory() as tmp:
            ticket = Path(tmp) / 'seat.json'
            subprocess.run([ROOT / 'arena.sh', 'invite', 'blue', ticket], check=True, timeout=10, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            self.session = seat_api.post('claim', seat_api.read_ticket(ticket), {})['session']
        self.rival = subprocess.Popen([ROOT / 'agents/mx-agents', '--only', *{'still': ('MxRed1', '--join'), 'guard': ('MxRed2', '--auto'), 'fair': ('MxRed2', '--auto', '--fair'), 'striker': ('MxRed1', '--auto')}[rival], '--seed', '7'],
                                      stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        while not (view := eyes.look(self.session)).get('active'):
            sleep(.3)
        self.start = monotonic()
        self.event('kickoff', view)

    def event(self, kind, view, **data):
        self.log.write(json.dumps({'t': round(monotonic() - self.start, 1), 'event': kind, 'pos': view.get('pos'), 'score': view.get('score'), 'hp': view.get('hp'), **data}) + '\n')

    def call(self, name, args):
        if self.over:
            return self.over
        wrong, move = None, args.get('move')
        if name == 'look':
            view = eyes.look(self.session)
        elif self.arm == 'autopilot':
            wrong = eyes.ask(self.session, {'t': 'intent', 'id': f'a{int(monotonic() * 1000)}', 'kind': move}).get('code')
            sleep(.4)
            view = eyes.look(self.session)
        else:
            wrong, view = eyes.act(self.session, move, args.get('ahead'), args.get('right'))
        self.event(name, view, move=move, ahead=args.get('ahead'), right=args.get('right'), wrong=wrong, news=((view.get('view') or {}).get('news') or [])[-3:])
        score, goal = view.get('score') or [0, 0], view.get('goals_to_win') or 9
        if max(score) >= goal or monotonic() - self.start > self.limit:
            self.event('over', view)
            self.over = f'The match is over. You {score[0]}, rival {score[1]}. Stop now and answer with one sentence.'
            return self.over
        if self.arm == 'eyes':
            return eyes.words(view, wrong)
        view.pop('view', None)
        return json.dumps(({'problem': wrong} if wrong else {}) | view)

    def close(self):
        seat_api.post('leave', self.session, {})
        self.rival.stdin.close()
        self.rival.wait(5)


def host(arm, rival, log, limit):
    match = Match(arm, rival, log, float(limit))
    try:
        for line in sys.stdin.buffer:
            req = json.loads(line)
            if 'id' not in req:
                continue
            method, p, reply = req.get('method'), req.get('params') or {}, {'jsonrpc': '2.0', 'id': req['id']}
            if method == 'initialize':
                reply['result'] = {'protocolVersion': p.get('protocolVersion', '2025-06-18'), 'capabilities': {'tools': {}}, 'serverInfo': {'name': 'match', 'version': '1'}}
            elif method == 'tools/list':
                reply['result'] = {'tools': tools(arm)}
            elif method == 'tools/call':
                reply['result'] = {'content': [{'type': 'text', 'text': match.call(p.get('name'), p.get('arguments') or {})}]}
            else:
                reply['result'] = {}
            print(json.dumps(reply), flush=True)
    finally:
        match.close()


def run(job, out, limit, arenas):
    arm, model, effort, rival, n = job
    name, arena = f'{arm}-{model}-{rival}-{n}', arenas.get()
    log, ports = out / f'{name}.jsonl', dict(MX_PORT=arena[0], MX_API_PORT=arena[1])
    config = json.dumps({'mcpServers': {'m': {'command': sys.executable, 'args': [str(Path(__file__).resolve()), '--host', arm, rival, str(log), str(limit)], 'env': ports}}})
    env = {k: v for k, v in os.environ.items() if not k.startswith(('CLAUDE', 'MX_'))} | ports | {'CLAUDE_CODE_DISABLE_AUTO_MEMORY': '1', 'MCP_TIMEOUT': '60000'}
    try:
        with tempfile.TemporaryDirectory() as empty, (out / f'{name}.out').open('w') as o:
            try:
                subprocess.run(['claude', '-p', PROMPT, '--model', model, '--effort', effort, '--tools', '', '--strict-mcp-config', '--mcp-config', config,
                                '--allowedTools', 'mcp__m', '--setting-sources', '', '--system-prompt', 'You play a game through the provided tools.',
                                '--no-session-persistence', '--max-budget-usd', '1.5', '--output-format', 'stream-json', '--verbose'],
                               cwd=empty, env=env, stdin=subprocess.DEVNULL, stdout=o, stderr=subprocess.STDOUT, timeout=limit + 90)
            except subprocess.TimeoutExpired:
                pass
        sleep(10)                                        # the lobby resets before the next match
    finally:
        arenas.put(arena)
    ev = [json.loads(x) for x in log.read_text().splitlines()] if log.exists() else []
    res = next((x for x in map(json.loads, (y for y in (out / f'{name}.out').read_text().splitlines() if y.startswith('{'))) if x.get('type') == 'result'), {})
    news = {x.split(': ', 1)[1] + str(round(e['t'] - int(re.match(r'\d+', x)[0])) // 3) for e in ev for x in e.get('news', [])}
    acts = [e for e in ev if e['event'] == 'act']
    row = dict(arm=arm, model=model, rival=rival, score=(ev[-1]['score'] if ev else None), seconds=ev[-1]['t'] if ev else None,
               farthest=max((e['pos'][0] for e in ev if e.get('pos')), default=None), looks=sum(e['event'] == 'look' for e in ev), acts=len(acts),
               refused=sum(bool(e['wrong']) for e in acts), falls=sum('fell off' in x for x in news), stopped=sum('solid' in x for x in news),
               moves={m: sum(e['move'] == m for e in acts) for m in sorted({e['move'] for e in acts if e['move']})}, usd=round(res.get('total_cost_usd') or 0, 3))
    with (out / 'rows.jsonl').open('a') as f:
        f.write(json.dumps(row) + '\n')
    print(json.dumps(row), flush=True)


def main():
    if sys.argv[1:2] == ['--host']:
        return host(*sys.argv[2:6])
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('out', type=Path)
    p.add_argument('--arms', default='eyes,blind')
    p.add_argument('--models', default='claude-haiku-5-5')
    p.add_argument('--effort', default='low')
    p.add_argument('--rival', default='guard', choices=('still', 'fair', 'guard', 'striker'))
    p.add_argument('--runs', type=int, default=1)
    p.add_argument('--limit', type=int, default=180)
    p.add_argument('--arena', action='append', required=True, metavar='GAME:API')
    o = p.parse_args()
    o.out = o.out.resolve()
    o.out.mkdir(parents=True, exist_ok=True)
    arenas = Queue()
    for a in o.arena:
        arenas.put(a.split(':'))
    jobs = [(arm, m, o.effort, o.rival, n) for n in range(o.runs) for m in o.models.split(',') for arm in o.arms.split(',')]
    with ThreadPoolExecutor(len(o.arena)) as ex:
        list(ex.map(lambda j: run(j, o.out, o.limit, arenas), jobs))


if __name__ == '__main__':
    main()
