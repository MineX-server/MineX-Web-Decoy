#!/usr/bin/env python3
"""Drive Blue over MCP with Red waiting. No model provider required."""
from match import BASE, Match, BLUE, RED
from time import sleep, monotonic
import argparse
import json
from pathlib import Path
import selectors
import subprocess


def run():
    with Match('--only', RED, '--join') as red:
        p = subprocess.Popen([BASE/'arena.sh','mcp',BLUE], stdout=subprocess.PIPE,
                             stdin=subprocess.PIPE,text=True)
        sel = selectors.DefaultSelector()
        sel.register(p.stdout,selectors.EVENT_READ)
        seq = 0
        def rpc(method, params):
            nonlocal seq
            seq += 1
            package = {'jsonrpc':'2.0','method':method,'params':params}
            if not method.startswith('notifications/'):
                package['id'] = seq
            p.stdin.write(json.dumps(package)+'\n')
            p.stdin.flush()
            if 'id' not in package:
                return
            assert sel.select(10), 'MCP timed out'
            response=json.loads(p.stdout.readline())
            assert response['id']==seq and 'result' in response, response
            return response['result']

        def tool(name,**args):
            result=rpc('tools/call',{'name':name,'arguments':args})
            return json.loads(result['content'][0]['text'])

        def observe(test, limit):
            until=monotonic()+limit
            while monotonic()<until:
                obs=tool('minex_observe')
                if test(obs):
                    return obs
                sleep(.125)
            raise AssertionError(obs)

        try:
            init=rpc('initialize', {'protocolVersion':'2025-06-18','capabilities':{},
                                    'clientInfo':{'name':'qa-arena','version':'1'}})
            rpc('notifications/initialized', {})
            names = [t['name'] for t in rpc('tools/list',{})['tools']]
            assert names==['minex_observe','minex_act']
            print('Tools',names,flush=True)
            obs=observe(lambda o:o['ready'] and o['online'], 8)
            assert obs['agent']==BLUE
            sleep(1.3)
            assert tool('minex_act',kind='join',id='join')['ok']
            assert tool('minex_act',kind='join',id='join')['code']=='duplicate'
            observe(lambda o:o['joined'] and o['active'] and o['ground'],17)
            assert tool('minex_act',kind='move_to',id='bound',x=500,z=1)['code']=='bounds'
            print('In play',flush=True)
            assert tool('minex_act',kind='goal',id='goal-1')['ok']
            obs=observe(lambda o:o['blue']==1,29)
            rival=red.wait(RED,lambda o:o['blue']==1)
            assert rival['red']==obs['red']==0
            return {'test':'Controlled MCP 1v1 with stationary opponent',
                    'mode':'local stdio','version':init['protocolVersion'],'tools':names,
                    'player':obs['agent'],'rejects_duplicates':True,'bounds':True,
                    'score':[obs['blue'],obs['red']],'confirmed_by_opponent':True}
        finally:
            p.stdin.close()
            sel.close()
            try:
                p.wait(timeout=4)
            except subprocess.TimeoutExpired:
                p.terminate()
                p.wait(timeout=4)
            p.stdout.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--report',type=Path)
    opt=parser.parse_args()
    report=json.dumps(run(),indent=2,ensure_ascii=False)+'\n'
    print(report)
    if opt.report:
        opt.report.write_text(report)
