#!/usr/bin/env python3
"""Connect two invited MCP clients and verify that only game data reaches the model."""
from contextlib import ExitStack
import json
from pathlib import Path
import selectors
import subprocess
from tempfile import TemporaryDirectory
from time import monotonic, sleep

ARENA = Path(__file__).resolve().parents[1] / 'arena.sh'


class Client:
    def __init__(self, stack, directory, team):
        self.path = Path(directory) / (team + '.json')
        issued = subprocess.check_output([ARENA, 'invite', team, self.path])
        assert self.path.stat().st_mode & 0o777 == 0o600
        self.secret = json.loads(self.path.read_text())['ticket'].encode()
        assert self.secret not in issued
        self.seq = 0
        self.proc = subprocess.Popen([ARENA, 'invited-mcp', self.path],
                                     stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        stack.callback(self.close)
        self.sel = stack.enter_context(selectors.DefaultSelector())
        self.sel.register(self.proc.stdout, selectors.EVENT_READ)
        first = self.rpc('initialize', {'protocolVersion': '2025-06-18'})
        assert first['result']['serverInfo']['name'] == 'minex-web-decoy-invited'
        self.rpc('notifications/initialized', {}, notify=True)
        tools = self.rpc('tools/list', {})['result']['tools']
        assert [t['name'] for t in tools] == ['minex_observe', 'minex_act']
        result = self.rpc('tools/call', {'name': 'minex_act', 'arguments': {
            'agent': 'MxRed4', 'kind': 'stop', 'id': 'override'}})
        assert result['error']['code'] == -32602
        again = subprocess.run([ARENA, 'invited-mcp', self.path], input=b'',
                               capture_output=True, timeout=6)
        assert again.returncode != 0 and self.secret not in again.stderr

    def rpc(self, method, params, notify=False):
        self.seq += 1
        msg = {'jsonrpc': '2.0', 'method': method, 'params': params}
        if not notify:
            msg['id'] = self.seq
        self.proc.stdin.write(json.dumps(msg).encode() + b'\n')
        self.proc.stdin.flush()
        if not notify:
            assert self.sel.select(15), 'MCP client timed out'
            line = self.proc.stdout.readline()
            assert line and self.secret not in line and b'"session":' not in line
            result = json.loads(line)
            assert result['id'] == self.seq
            return result

    def call(self, name='minex_observe', **args):
        result = self.rpc('tools/call', {'name': name, 'arguments': args})['result']
        assert not result['isError'], result
        return json.loads(result['content'][0]['text'])

    def close(self):
        self.proc.stdin.close()
        try:
            self.proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            self.proc.terminate()
            self.proc.wait(timeout=5)
        self.proc.stdout.close()


with TemporaryDirectory() as tmp, ExitStack() as scope:
    blue = Client(scope, tmp, 'blue')
    red = Client(scope, tmp, 'red')
    deadline = monotonic() + 25
    while monotonic() < deadline:
        a, b = blue.call(), red.call()
        assert a['agent'] == 'MxBlue1' and b['agent'] == 'MxRed1'
        if a['active'] and b['active']:
            break
        sleep(.75)
    else:
        raise TimeoutError('The match did not start')
    for client, action in [(blue, 'goal'), (red, 'defend')]:
        assert client.call('minex_act', id='first', kind=action)['ok']
    sleep(2)
    assert blue.call()['pos'][0] > a['pos'][0] + 2
    assert red.call()['activity'] == 'defending'
    print('Two invited MCP clients joined. Blue advanced, Red defended. Reuse and overrides denied.')
