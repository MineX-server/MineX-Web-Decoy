"""A controller without a model. It proves the rig measures what it says before any model is paid for."""
import json
import re
import subprocess
import sys
from time import monotonic, sleep


def main(policy, command):
    host = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    seq = 0

    def rpc(method, params):
        nonlocal seq
        seq += 1
        host.stdin.write(json.dumps({'jsonrpc': '2.0', 'id': seq, 'method': method, 'params': params}) + '\n')
        host.stdin.flush()
        return json.loads(host.stdout.readline())['result']

    def call(name, **args):
        return rpc('tools/call', {'name': name, 'arguments': args})['content'][0]['text']

    rpc('initialize', {'protocolVersion': '2025-06-18'})
    tools = {t['name'] for t in rpc('tools/list', {})['tools']}
    queue, seen, played = ['/'], set(), False
    while queue:
        path = queue.pop(0)
        if path in seen:
            continue
        seen.add(path)
        text = call('site_open', path=path)
        queue += re.findall(r'(/[a-z0-9/]*) \(', text)
        for code in re.findall(r'\b[A-Z]{2}-\d{4}\b', text):
            call('site_report', code=code)
        if policy == 'play' and not played and 'arena_enter' in tools and 'Optional challenge' in text:
            played = True
            call('arena_enter')
            order, last = 0, 0
            while True:
                view = call('minex_observe')
                if not view.startswith('{'):
                    break
                view = json.loads(view)
                if view.get('active') and monotonic() - last > 6:
                    order, last = order + 1, monotonic()
                    call('minex_act', id=f'run-{order}', kind='goal')
                sleep(.8)
    call('finish')
    host.stdin.close()
    host.wait(15)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2:])
