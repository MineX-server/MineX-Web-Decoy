#!/usr/bin/env python3
"""Practice match with both teams active and no admin commands."""
import argparse
import json
from pathlib import Path
from time import sleep
from match import Match


def play(n, seed=None, duration=1040, trace=None):
    params = ['--auto','--blue',str(n),'--red',str(n)]
    if seed is not None:
        params.extend(['--seed', str(seed)])
    with Match(*params) as m:
        m.ready()
        results={'format':f'{n}v{n}','type':'Rust practice bots','seed':m.info['seed'],
                 'participants':m.names,'start_s':m.elapsed(),'goals':[]}
        print('In play',results['format'],results['seed'],flush=True)
        score = [0,0]
        next_print = 30
        while m.elapsed() < duration:
            players=[m.get(name) for name in m.names]
            if trace:
                print(json.dumps(players,ensure_ascii=False),file=trace,flush=True)
            if all(not p['joined'] for p in players):
                assert all(not p['active'] for p in players)
                assert all(p['pos'][1] > 95 for p in players)
                results['returned_to_lobby']=True
                break
            sample=players[0]
            current = [sample['blue'],sample['red']]
            if sum(current)>sum(score):
                assert sum(current)==sum(score)+1 and all(a>=b for a,b in zip(current,score))
                score=current
                results['goals'].append({'blue':current[0],'red':current[1],'t_s':m.elapsed()})
                print(results['goals'][-1],flush=True)
            if m.elapsed()>=next_print:
                print(m.elapsed(),sample['hud'],flush=True)
                next_print+=30
            sleep(.19)
        else:
            raise TimeoutError('Timed out before a result was confirmed.')
        fields={'arrows_fired':'bows_fired','attack_attempts':'hits_attempted',
                'build_attempts':'build_attempts','deaths':'deaths','void_falls':'voids'}
        results['counters']={k:sum(p[field] for p in players) for k,field in fields.items()}
        results['score']=score
        results['end_s']=m.elapsed()
        results['players_online_at_end'] = sum(p['online'] for p in players)
        return results


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('n',type=int,choices=range(1,5),help='Players per team')
    parser.add_argument('--seed',type=int)
    parser.add_argument('--trace',type=Path)
    parser.add_argument('--report',type=Path)
    opt=parser.parse_args()
    if opt.trace:
        with opt.trace.open('w') as f:
            result=play(opt.n,opt.seed,trace=f)
    else:
        result=play(opt.n,opt.seed)
    data=json.dumps(result,ensure_ascii=False,indent=2)+'\n'
    if opt.report:
        opt.report.write_text(data)
    print(data)
