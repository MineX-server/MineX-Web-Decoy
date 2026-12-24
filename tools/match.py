#!/usr/bin/env python3
"""Black-box test with MineX protocol clients. Requires an empty arena."""
import argparse
import json
import os
import selectors
import subprocess
from pathlib import Path
from time import monotonic, sleep

BASE = Path(__file__).resolve().parents[1]
BLUE, RED = 'MxBlue1', 'MxRed1'


class Match:
    def __init__(self, *args):
        self.proc = subprocess.Popen([os.environ.get('MX_BIN', BASE/'agents/mx-agents'), *args],
                                     stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.selector = selectors.DefaultSelector()
        self.selector.register(self.proc.stdout, selectors.EVENT_READ)
        self.started = monotonic()
        self.seq = 0
        self.info = self.reply(35)
        self.names = self.info["players"]

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.proc.stdin.close()
        self.selector.close()
        try:
            self.proc.wait(timeout=4)
        except subprocess.TimeoutExpired:
            self.proc.terminate()
            self.proc.wait(timeout=4)
        self.proc.stdout.close()

    def reply(self, timeout=4):
        if not self.selector.select(timeout):
            raise TimeoutError('Client timed out')
        raw = self.proc.stdout.readline()
        if not raw:
            raise RuntimeError('Client disconnected')
        return json.loads(raw)

    def send(self, **data):
        self.proc.stdin.write(json.dumps(data)+'\n')
        self.proc.stdin.flush()
        return self.reply()

    def get(self, player=BLUE):
        data = self.send(t='perceive', agent=player)
        if not data.get('online'):
            raise RuntimeError(f'{player} offline')
        return data

    def act(self, player, kind, **kwargs):
        self.seq += 1
        result = self.send(t='intent', agent=player, kind=kind, id=f'qa-{self.seq}', **kwargs)
        if not result.get('ok'):
            raise RuntimeError(f'{kind} for {player}: {result}')
        return result

    def wait(self, player, check, seconds=10, interval=.08):
        until = monotonic()+seconds
        while monotonic() < until:
            obs = self.get(player)
            if check(obs):
                return obs
            sleep(interval)
        raise TimeoutError(f'{player}: {obs}')

    def ready(self):
        for name in self.names:
            self.wait(name, lambda o: o['joined'] and o['active'] and o['columns'] >= 4, 22)

    def elapsed(self):
        return round(monotonic()-self.started, 2)


def goals():
    with Match('--join') as mx:
        mx.ready()
        log = {'format': 'Controlled 1v1 with stationary opponent', 'start_s': mx.elapsed(), 'goals': []}
        print('Start', mx.elapsed(), flush=True)
        target = mx.get(BLUE)['goals_to_win']
        assert target in (3, 5), target
        log['goals_to_win'] = target
        for i in range(1, target+1):
            obs = mx.wait(BLUE, lambda o: o['active'] and o['ground'] and o['arrow'])
            assert obs['blue'] == i-1 and obs['red'] == 0 and abs(obs['pos'][0]+33.5) < 0.5
            mx.act(BLUE, 'goal')
            obs = mx.wait(BLUE, lambda o: o['blue'] == i, 34)
            assert obs['red'] == 0
            mx.wait(RED, lambda o: o['blue'] == i and not o['active'])
            log['goals'].append({'blue': i, 'red': 0, 't_s': mx.elapsed()})
            print(log['goals'][-1], flush=True)
        mx.wait(BLUE, lambda o: not o['joined'] and not o['active'] and o['pos'][1] > 98, 15)
        log.update(returned_to_lobby=True, end_s=mx.elapsed())
        return log


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    result = goals()
    data = json.dumps(result, ensure_ascii=False, indent=2)+'\n'
    if args.report:
        args.report.write_text(data)
    print(data)
