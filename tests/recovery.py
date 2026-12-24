#!/usr/bin/env python3
"""Kill a throwaway server in the middle of a match, start it again and play from the lobby.

Set MC26_HOME and choose a free MX_PORT. The world is created in a temporary directory and removed.
"""
import argparse
import os
from pathlib import Path
import signal
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import monotonic, sleep

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from match import BLUE, Match  # noqa: E402


class Server:
    def __init__(self, launcher, world, goals):
        self.log = Path(str(world) + '.log')
        start = self.log.stat().st_size if self.log.exists() else 0
        with self.log.open('ab') as out:
            self.proc = subprocess.Popen([launcher, 'server', world], stdin=subprocess.PIPE, stdout=out,
                                         stderr=subprocess.STDOUT, start_new_session=True,
                                         env={**os.environ, 'MX_MAP': 'practice', 'MX_GOALS': str(goals)})
        until = monotonic() + 60
        while b'Done (' not in self.log.read_bytes()[start:]:
            if self.proc.poll() is not None or monotonic() > until:
                raise RuntimeError(self.log.read_text()[-600:])
            sleep(.3)

    def say(self, line):
        self.proc.stdin.write(line.encode() + b'\n')
        self.proc.stdin.flush()

    def kill(self):
        if self.proc.poll() is None:
            os.killpg(self.proc.pid, signal.SIGKILL)
        self.proc.wait()
        self.proc.stdin.close()


def run(launcher):
    with TemporaryDirectory(prefix='mx-recovery-') as tmp:
        world = Path(tmp) / 'world'
        server = Server(launcher, world, 5)
        try:
            with Match('--join') as match:
                match.ready()
                match.act(BLUE, 'goal')
                match.wait(BLUE, lambda o: o['blue'] == 1, 34)
                # An autosave in the middle of a match, then a crash.
                server.say('save-all flush')
                sleep(2)
                server.kill()
            server = Server(launcher, world, 3)
            sleep(3)
            with Match('--join') as match:
                match.ready()
                state = match.get(BLUE)
                assert [state['blue'], state['red']] == [0, 0], state
                print('Both players rejoined at 0-0 after an unclean stop.', flush=True)
                if 'goals_to_win' in state:
                    assert state['goals_to_win'] == 3, state
                    print('The restarted world took the new target.')
        finally:
            server.kill()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--launcher', type=Path, default=ROOT / 'arena.sh')
    run(parser.parse_args().launcher.resolve())
