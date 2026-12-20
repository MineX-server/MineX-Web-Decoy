#!/usr/bin/env python3
"""Verify gameplay and inventory using only player actions."""
from match import Match, BLUE, RED
from time import sleep
import argparse
from pathlib import Path
import json


def run():
    with Match('--join') as mx:
        log = {}
        def note(k, val=True):
            log[k] = val
            print(mx.elapsed(), k, val, flush=True)
        def go(player, x, z=.5, seconds=18):
            mx.act(player, 'move_to', x=x, z=z)
            return mx.wait(player, lambda o: o['target'] is None and abs(o['pos'][0]-x)<.13 and abs(o['pos'][2]-z)<.13, seconds)

        mx.ready()
        note('entry')
        mx.act(RED, 'move_to', x=5.5, z=.5)
        go(BLUE, -8.5)
        note('positions', [mx.get(n)['pos'] for n in (BLUE, RED)])
        mx.wait(BLUE,lambda o: o['opponents'])
        mx.act(BLUE, 'shoot')
        shot=mx.wait(BLUE,lambda o: not o['arrow'], 3,.015)
        hurt=mx.wait(RED,lambda o: o['health']<20, 2)
        note('enemy_health_after_arrow', hurt['health'])
        ammo=mx.wait(BLUE,lambda o:o['arrow'],5,.015)
        ticks=ammo['tick']-shot['tick']
        note('reload_client_ticks', ticks)
        assert 67<=ticks<=74
        protected=mx.send(t='intent',agent=BLUE,kind='dig',x=-8,z=0,id='original')
        assert protected['code']=='protected'
        note('original_blocks_protected')
        mx.act(BLUE, 'build', x=-7, z=0)
        mx.wait(BLUE, lambda o: [-7,80,0] in o['visible_concrete'], 3)
        note('block_confirmed')
        sleep(.5)
        mx.act(BLUE, 'dig', x=-7, z=0)
        mx.wait(BLUE,lambda o: [-7,80,0] not in o['visible_concrete'],3)
        note('block_removed')
        sleep(.75)
        go(BLUE, -8.5, 1.09)
        sleep(.75)
        mx.act(BLUE, 'build', x=-8,z=1)
        mx.wait(BLUE, lambda o: [-8,79,1] in o['visible_concrete'],3)
        note('side_extension')
        sleep(1)
        mx.act(BLUE, 'move_to',x=-8.5,z=-4.5)
        mx.wait(BLUE,lambda o:o['pos'][1]<74,4,.03)
        respawned=mx.wait(BLUE,lambda o: o['ground'] and o['pos'][0]<-33 and o['arrow'] and o['active'] and o['health']==20, 4)
        note('void_respawn',respawned['pos'])
        mx.act(BLUE,'goal')
        mx.wait(BLUE,lambda o:o['blue']==1 and not o['active'],31)
        mx.wait(BLUE,lambda o:o['active'])
        go(BLUE,-9.5)
        mx.wait(BLUE,lambda o: [-8,79,1] in o['visible_concrete'],3)
        note('block_kept_after_goal')
        mx.act(RED,'leave')
        mx.wait(BLUE,lambda o: not o['active'] and o['joined'],3)
        note('pause')
        sleep(1)
        mx.act(RED,'join')
        mx.wait(BLUE,lambda o: o['active'] and o['blue']==1,8)
        note('resumed')
        return log

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--report', type=Path)
    options=parser.parse_args()
    result=run()
    if options.report:
        options.report.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
