#!/usr/bin/env python3
"""Open a local practice broadcast and cleanly release the players on Ctrl+C."""
import argparse
from contextlib import ExitStack
import hashlib
import http.client
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
from time import monotonic, sleep

ROOT = Path(__file__).resolve().parents[1]
PORT = int(os.environ.get('MX_WEB_PORT', 17844))
URL = f'http://127.0.0.1:{PORT}/watch'


def build():
    """Match web/app.cjs. A viewer left running from an earlier checkout reports another value."""
    code = b''.join((ROOT / 'web' / name).read_bytes() for name in ('app.cjs', 'seats.cjs'))
    return hashlib.sha256(code).hexdigest()[:12]


def status():
    conn = http.client.HTTPConnection('127.0.0.1', PORT, timeout=2)
    try:
        conn.request('GET', '/status')
        response = conn.getresponse()
        state = json.loads(response.read(4096))
        if response.status != 200 or not {'live', 'stage', 'replay'} <= state.keys():
            raise SystemExit(f'Port {PORT} is already in use by another service.')
        return state
    except ConnectionRefusedError:
        return None
    finally:
        conn.close()


def stop(child, mode):
    if child.poll() is None:
        if mode == 'web':
            child.terminate()
        elif mode == 'broadcast':
            try:
                child.stdin.write(b'quit\n')
            except BrokenPipeError:
                pass
    try:
        child.stdin.close()
    except BrokenPipeError:
        pass
    try:
        child.wait(timeout=7)
    except subprocess.TimeoutExpired:
        os.killpg(child.pid, signal.SIGTERM)
        child.wait(timeout=5)


def launch(stack, mode, *args):
    child = subprocess.Popen([ROOT / 'arena.sh', mode, *args], stdin=subprocess.PIPE,
                             start_new_session=True)
    stack.callback(stop, child, mode)
    return child


def wait_until(child, check, seconds):
    deadline = monotonic() + seconds
    while monotonic() < deadline:
        if child.poll() is not None:
            raise SystemExit('Startup failed. Check the server, local profiles and dependencies.')
        state = status()
        if state and check(state):
            return
        sleep(.4)
    raise SystemExit('The local viewer did not become ready.')


def run(size):
    if not (ROOT / 'agents/mx-agents').is_file():
        raise SystemExit('Run ./arena.sh build first.')
    with ExitStack() as stack:
        viewer = None
        state = status()
        if state and state['live']:
            raise SystemExit('An existing broadcast is already live at ' + URL)
        if state and state.get('build') != build():
            raise SystemExit('The viewer on ' + URL + ' is running older code. Stop it and try again.')
        if state is None:
            viewer = launch(stack, 'web')
            wait_until(viewer, lambda state: True, 10)
        camera = launch(stack, 'broadcast', 'auto')
        wait_until(camera, lambda state: state['live'], 75)
        bots = launch(stack, 'agents', '--blue', size, '--red', size, '--auto', '--repeat')
        print(f'Watch {size}v{size} at {URL}. Press Ctrl+C to stop the demo.', flush=True)
        while all(p is None or p.poll() is None for p in (viewer, camera, bots)):
            sleep(.5)
        raise SystemExit('A demo process exited. Check the lab console.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('size', nargs='?', choices=list('1234'), default='3')
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    try:
        run(parser.parse_args().size)
    except KeyboardInterrupt:
        print('Demo stopped.')
