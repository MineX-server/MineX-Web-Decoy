#!/usr/bin/env python3
"""Expose a single invited player over MCP stdio. Only the wrapper holds the ticket."""
import http.client
import json
import os
from pathlib import Path
import re
import signal
import stat
import sys

TOOLS = json.loads((Path(__file__).resolve().parents[1] / 'agents/src/tools.json').read_text())
VERSIONS = ('2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25')


def read_ticket(file):
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    with os.fdopen(os.open(file, flags)) as f:
        info = os.fstat(f.fileno())
        if (info.st_uid != os.getuid() or not stat.S_ISREG(info.st_mode)
                or info.st_mode & 0o077 or info.st_size > 1024):
            raise ValueError('Expected a private ticket file')
        ticket = json.load(f)['ticket']
        if not re.fullmatch(r'[A-Za-z0-9_-]{43}', ticket):
            raise ValueError('Invalid ticket')
        return ticket


def post(route, key, data):
    conn = http.client.HTTPConnection('127.0.0.1', int(os.environ.get('MX_API_PORT', 17845)), timeout=12)
    try:
        conn.request('POST', '/v1/' + route, json.dumps(data, allow_nan=False), {
            'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key
        })
        response = conn.getresponse()
        value = json.loads(response.read())
        if response.status != 200:
            return {'t': 'error', 'code': value.get('error', 'unavailable')}
        return value
    finally:
        conn.close()


def call(params, session):
    name, args = params.get('name'), params.get('arguments', {})
    if not isinstance(args, dict):
        raise ValueError('Expected an object')
    if name == 'minex_observe' and not args:
        data = {'t': 'perceive'}
    elif name == 'minex_act' and args.keys() <= {'id', 'kind', 'x', 'z'}:
        data = {'t': 'intent', **args}
    else:
        raise ValueError('Unknown tool or field')
    value = post('action', session, data)
    failed = value.get('t') == 'error' or value.get('ok') is False
    return {'content': [{'type': 'text', 'text': json.dumps(value, separators=(',', ':'))}],
            'isError': failed}


def serve(seat):
    initialized, ready = False, False
    player = seat['agent']
    for line in iter(lambda: sys.stdin.buffer.readline(16385), b''):
        if len(line) > 16384:
            return
        reply = {'jsonrpc': '2.0', 'id': None}
        try:
            req = json.loads(line)
            if not isinstance(req, dict) or req.get('jsonrpc') != '2.0':
                raise ValueError('Invalid request')
            method, params = req.get('method'), req.get('params', {})
            if 'id' not in req:
                if method == 'notifications/initialized' and initialized:
                    ready = True
                continue
            if type(req['id']) not in (int, str) or not isinstance(params, dict):
                raise ValueError('Invalid parameters')
            reply['id'] = req['id']
            if method == 'initialize':
                initialized, ready = True, False
                version = params.get('protocolVersion')
                reply['result'] = {
                    'protocolVersion': version if version in VERSIONS else '2025-06-18',
                    'capabilities': {'tools': {'listChanged': False}},
                    'serverInfo': {'name': 'minex-web-decoy-invited', 'version': '0.1.0'},
                    'instructions': f'You control {player}. You join automatically. Wait for active. '
                                    'The first team to reach goals_to_win wins. Scores are [Blue, Red]. '
                                    'Use goal to cross the bridge or defend to protect your goal. '
                                    'Check progress after a few seconds.'
                }
            elif method == 'ping':
                reply['result'] = {}
            elif not ready:
                reply['error'] = {'code': -32002, 'message': 'Initialize the session first'}
            elif method == 'tools/list':
                reply['result'] = TOOLS
            elif method == 'tools/call':
                reply['result'] = call(params, seat['session'])
            else:
                reply['error'] = {'code': -32601, 'message': 'Unknown method'}
        except (ValueError, TypeError, RecursionError):
            reply['error'] = {'code': -32602, 'message': 'Invalid arguments'}
        print(json.dumps(reply, separators=(',', ':')), flush=True)


def main():
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    seat = post('claim', read_ticket(sys.argv[1]), {})
    if 'session' not in seat:
        sys.exit('The ticket expired, was used or the player is unavailable.')
    try:
        serve(seat)
    finally:
        post('leave', seat['session'], {})


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, TypeError, KeyError, http.client.HTTPException):
        sys.exit('Check the private invitation file, seat service and arena.')
