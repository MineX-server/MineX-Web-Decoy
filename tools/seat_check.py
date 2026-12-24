#!/usr/bin/env python3
"""Exercise the private seat lifecycle without ever printing or saving bearer credentials."""
import json
import os
import subprocess
from pathlib import Path
from time import sleep, monotonic
from urllib.request import Request, build_opener, ProxyHandler
from urllib.error import HTTPError

BASE = Path(__file__).resolve().parents[1]
LOCAL = 'http://127.0.0.1:'
WEB = int(os.environ.get('MX_WEB_PORT', 17844))
API = int(os.environ.get('MX_API_PORT', 17845))
CLIENT = build_opener(ProxyHandler({}))


def request(port, path, expected, key=None, data=None):
    headers = {'Content-Type': 'application/json'}
    if key:
        headers['Authorization'] = 'Bearer '+key
    request = Request(LOCAL+str(port)+path, headers=headers,
                      data=None if data is None else json.dumps(data).encode())
    try:
        response = CLIENT.open(request, timeout=12)
    except HTTPError as exc:
        response = exc
    with response:
        assert response.status == expected, (path, response.status)
        return json.load(response)


def main():
    request(WEB, '/v1/claim', 404)
    request(WEB, '/v1/action', 405, data={})
    request(API, '/v1/claim', 401, data={})
    sessions = []
    acts = []
    try:
        for side in ['blue', 'red']:
            ticket = json.loads(subprocess.check_output([BASE/'arena.sh','invite',side]))
            result = request(API,'/v1/claim',200,ticket['ticket'],{})
            sessions.append(result['session'])
            request(API,'/v1/claim',401,ticket['ticket'],{})
            assert result['team']==side and result['agent']==ticket['agent']
            request(API,'/v1/action',400,result['session'],{'t':'perceive','agent':'MxBlue4'})
            request(API,'/v1/action',400,result['session'],{'t':'intent','id':'unknown','kind':'console'})
            print('Claimed',result['agent'],'and rejected ticket reuse',flush=True)
        deadline = monotonic()+25
        while monotonic()<deadline:
            states=[request(API,'/v1/action',200,t,{'t':'perceive'}) for t in sessions]
            if all(s['active'] and s['joined'] for s in states):
                break
            sleep(.8)
        else:
            raise TimeoutError('Seats did not enter the same match')
        for key,action in zip(sessions,['goal','defend']):
            res = request(API,'/v1/action',200,key,{'t':'intent','id':'first','kind':action})
            assert res['ok']
            acts.append(action)
        sleep(2)
        state = request(API,'/v1/action',200,sessions[0],{'t':'perceive'})
        assert state['pos'][0] > -31 and state['activity']=='moving', state
    finally:
        for key in sessions:
            request(API,'/v1/leave',200,key,{})
            request(API,'/v1/action',401,key,{'t':'perceive'})
    print(json.dumps({'same_match':True,'actions':acts,'reuse_denied':True,'seat_switch_denied':True,
                      'spectator_read_only':True,'sessions_closed':True}))


if __name__=='__main__':
    main()
