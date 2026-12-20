#!/usr/bin/env python3
"""Exercise the private seat lifecycle without ever printing or saving bearer credentials."""
import json
import subprocess
from pathlib import Path
from time import sleep, monotonic
from urllib.request import Request, build_opener, ProxyHandler
from urllib.error import HTTPError

BASE = Path(__file__).resolve().parents[1]
LOCAL = 'http://127.0.0.1:'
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
    request(17844, '/v1/claim', 404)
    request(17844, '/v1/action', 405, data={})
    request(17845, '/v1/claim', 401, data={})
    sessions = []
    acts = []
    try:
        for side in ['blue', 'red']:
            ticket = json.loads(subprocess.check_output([BASE/'arena.sh','invite',side]))
            result = request(17845,'/v1/claim',200,ticket['ticket'],{})
            sessions.append(result['session'])
            request(17845,'/v1/claim',401,ticket['ticket'],{})
            assert result['team']==side and result['agent']==ticket['agent']
            request(17845,'/v1/action',400,result['session'],{'t':'perceive','agent':'MxBlue4'})
            request(17845,'/v1/action',400,result['session'],{'t':'intent','id':'unknown','kind':'console'})
            print('Claimed',result['agent'],'and rejected ticket reuse',flush=True)
        deadline = monotonic()+25
        while monotonic()<deadline:
            states=[request(17845,'/v1/action',200,t,{'t':'perceive'}) for t in sessions]
            if all(s['active'] and s['joined'] for s in states):
                break
            sleep(.8)
        else:
            raise TimeoutError('Seats did not enter the same match')
        for key,action in zip(sessions,['goal','defend']):
            res = request(17845,'/v1/action',200,key,{'t':'intent','id':'first','kind':action})
            assert res['ok']
            acts.append(action)
        sleep(2)
        state = request(17845,'/v1/action',200,sessions[0],{'t':'perceive'})
        assert state['pos'][0] > -31 and state['activity']=='moving', state
    finally:
        for key in sessions:
            request(17845,'/v1/leave',200,key,{})
            request(17845,'/v1/action',401,key,{'t':'perceive'})
    print(json.dumps({'same_match':True,'actions':acts,'reuse_denied':True,'seat_switch_denied':True,
                      'spectator_read_only':True,'sessions_closed':True}))


if __name__=='__main__':
    main()
